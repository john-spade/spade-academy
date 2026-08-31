import { db } from '../db/index.js';
import { supportThreads, supportMessages, users, organizations, notifications } from '../db/schema.js';
import { and, eq, desc, asc, sql, or, isNull, gt, count } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';

/**
 * Product support: a customer talking to Verge staff about the software.
 *
 * Not to be confused with the SB 553 interactive Q&A in `company_questions`,
 * where an employee asks their own employer about their own workplace plan
 * and the exchange is compliance evidence. Nothing here is evidence of
 * anything; it is a helpdesk.
 */

const MAX_BODY = 4000;

const isStaff = (req: AuthRequest) => req.user?.role === 'ADMIN';

/** A thread is only visible to the person who opened it, or to Verge staff. */
const loadVisibleThread = async (req: AuthRequest, threadId: string) => {
    const [thread] = await db.select().from(supportThreads)
        .where(eq(supportThreads.id, threadId)).limit(1);
    if (!thread) return null;
    if (isStaff(req)) return thread;
    return thread.userId === req.user?.id ? thread : null;
};

/**
 * GET /api/support/threads
 *
 * The signed-in person's own conversations, newest activity first, each with
 * the count of staff replies they have not read yet.
 */
export const myThreads = async (req: AuthRequest, res: Response) => {
    const actorId = req.user!.id;

    try {
        const rows = await db.select({
            id: supportThreads.id,
            subject: supportThreads.subject,
            status: supportThreads.status,
            lastMessageAt: supportThreads.lastMessageAt,
            createdAt: supportThreads.createdAt,
            // Aliased and fully qualified on purpose: inside a raw template
            // Drizzle emits bare column names, and `support_messages` has an
            // `id` of its own, so an unqualified correlation binds to the
            // wrong table and silently counts zero.
            unread: sql<number>`(
                select count(*) from "support_messages" m
                where m."thread_id" = "support_threads"."id"
                  and m."from_staff" = true
                  and ("support_threads"."last_user_read_at" is null
                       or m."created_at" > "support_threads"."last_user_read_at")
            )`,
        }).from(supportThreads)
            .where(eq(supportThreads.userId, actorId))
            .orderBy(desc(supportThreads.lastMessageAt));

        return res.json({
            threads: rows.map((t) => ({ ...t, unread: Number(t.unread) })),
            unreadTotal: rows.reduce((sum, t) => sum + Number(t.unread), 0),
        });
    } catch (error) {
        console.error('My support threads error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/support/threads — opens a conversation with a first message. */
export const createThread = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const subject = String(req.body?.subject ?? '').trim();
    const body = String(req.body?.body ?? '').trim();

    if (!subject) return res.status(400).json({ message: 'Give your message a subject.' });
    if (!body) return res.status(400).json({ message: 'Write your message before sending.' });
    if (body.length > MAX_BODY) return res.status(400).json({ message: 'That message is too long.' });

    try {
        const thread = await db.transaction(async (tx) => {
            const [created] = await tx.insert(supportThreads).values({
                userId: actor.id,
                organizationId: actor.organizationId ?? null,
                subject: subject.slice(0, 200),
                // The opener has by definition read their own message.
                lastUserReadAt: new Date(),
            }).returning();

            await tx.insert(supportMessages).values({
                threadId: created.id,
                senderUserId: actor.id,
                fromStaff: false,
                body,
            });

            return created;
        });

        await recordAudit(req, {
            action: 'support.thread.opened', entityType: 'support_thread', entityId: thread.id,
            detail: { subject: thread.subject },
        });

        return res.status(201).json({ thread });
    } catch (error) {
        console.error('Create support thread error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** GET /api/support/threads/:id — the conversation itself. */
export const threadMessages = async (req: AuthRequest, res: Response) => {
    const threadId = req.params.id as string;

    try {
        const thread = await loadVisibleThread(req, threadId);
        if (!thread) return res.status(404).json({ message: 'Conversation not found' });

        const messages = await db.select({
            id: supportMessages.id,
            body: supportMessages.body,
            fromStaff: supportMessages.fromStaff,
            createdAt: supportMessages.createdAt,
            senderName: users.fullName,
        }).from(supportMessages)
            .innerJoin(users, eq(supportMessages.senderUserId, users.id))
            .where(eq(supportMessages.threadId, threadId))
            .orderBy(asc(supportMessages.createdAt));

        // Opening a conversation marks the other side's messages as seen.
        await db.update(supportThreads)
            .set(isStaff(req) ? { lastStaffReadAt: new Date() } : { lastUserReadAt: new Date() })
            .where(eq(supportThreads.id, threadId));

        return res.json({ thread, messages });
    } catch (error) {
        console.error('Support thread messages error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** POST /api/support/threads/:id/messages — a reply from either side. */
export const postMessage = async (req: AuthRequest, res: Response) => {
    const actor = req.user!;
    const threadId = req.params.id as string;
    const body = String(req.body?.body ?? '').trim();

    if (!body) return res.status(400).json({ message: 'Write your message before sending.' });
    if (body.length > MAX_BODY) return res.status(400).json({ message: 'That message is too long.' });

    try {
        const thread = await loadVisibleThread(req, threadId);
        if (!thread) return res.status(404).json({ message: 'Conversation not found' });

        const staff = isStaff(req);
        const now = new Date();

        const message = await db.transaction(async (tx) => {
            const [created] = await tx.insert(supportMessages).values({
                threadId,
                senderUserId: actor.id,
                fromStaff: staff,
                body,
            }).returning();

            await tx.update(supportThreads).set({
                lastMessageAt: now,
                // The sender has read their own message; the other side has not.
                ...(staff ? { lastStaffReadAt: now } : { lastUserReadAt: now }),
                // A staff reply is waiting on the customer; a customer reply
                // reopens a thread staff may have considered finished.
                status: staff ? 'PENDING' : 'OPEN',
            }).where(eq(supportThreads.id, threadId));

            return created;
        });

        // Tell the customer in-product. Staff watch the inbox, so they get no
        // notification row — it would be one per staff member per message.
        if (staff) {
            await db.insert(notifications).values({
                userId: thread.userId,
                title: 'Verge support replied',
                message: `We have replied about "${thread.subject}".`,
            });
        }

        return res.status(201).json({ message });
    } catch (error) {
        console.error('Post support message error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/**
 * GET /api/support/inbox — Verge staff only.
 *
 * Every customer conversation, with who it is from and whether it is waiting
 * on us. Ordered so the ones needing an answer surface first.
 */
export const inbox = async (req: AuthRequest, res: Response) => {
    const status = String(req.query.status ?? 'all');

    try {
        const where = ['OPEN', 'PENDING', 'RESOLVED'].includes(status)
            ? eq(supportThreads.status, status as 'OPEN' | 'PENDING' | 'RESOLVED')
            : undefined;

        const rows = await db.select({
            id: supportThreads.id,
            subject: supportThreads.subject,
            status: supportThreads.status,
            lastMessageAt: supportThreads.lastMessageAt,
            createdAt: supportThreads.createdAt,
            userName: users.fullName,
            userEmail: users.email,
            organizationName: organizations.name,
            unread: sql<number>`(
                select count(*) from "support_messages" m
                where m."thread_id" = "support_threads"."id"
                  and m."from_staff" = false
                  and ("support_threads"."last_staff_read_at" is null
                       or m."created_at" > "support_threads"."last_staff_read_at")
            )`,
            preview: sql<string>`(
                select m."body" from "support_messages" m
                where m."thread_id" = "support_threads"."id"
                order by m."created_at" desc limit 1
            )`,
        }).from(supportThreads)
            .innerJoin(users, eq(supportThreads.userId, users.id))
            .leftJoin(organizations, eq(supportThreads.organizationId, organizations.id))
            .where(where)
            .orderBy(desc(supportThreads.lastMessageAt))
            .limit(100);

        const threads = rows.map((t) => ({ ...t, unread: Number(t.unread) }));

        return res.json({
            threads,
            counts: {
                waitingOnUs: threads.filter((t) => t.unread > 0).length,
                open: threads.filter((t) => t.status === 'OPEN').length,
            },
        });
    } catch (error) {
        console.error('Support inbox error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};

/** PATCH /api/support/threads/:id — staff change a conversation's state. */
export const updateThread = async (req: AuthRequest, res: Response) => {
    const threadId = req.params.id as string;
    const { status } = req.body || {};

    if (!['OPEN', 'PENDING', 'RESOLVED'].includes(status)) {
        return res.status(400).json({ message: 'Unknown status.' });
    }

    try {
        const [thread] = await db.update(supportThreads)
            .set({ status })
            .where(eq(supportThreads.id, threadId))
            .returning();

        if (!thread) return res.status(404).json({ message: 'Conversation not found' });

        await recordAudit(req, {
            action: 'support.thread.status', entityType: 'support_thread', entityId: threadId,
            detail: { status },
        });

        return res.json({ thread });
    } catch (error) {
        console.error('Update support thread error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};
