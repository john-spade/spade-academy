import { db } from '../db/index.js';
import { modules, lessons, quizzes, questions, quizAttempts, enrollments, notifications, userModuleProgress, userLessonProgress } from '../db/schema.js';
import { deleteFileFromUrl } from '../utils/file.js';
import { eq, count, sql, and, inArray } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { checkAndGenerateCertificate } from './progress.js';
import { recordAudit } from '../services/audit.js';

/**
 * Progress may only be recorded against a course the learner is actually
 * assigned. Without this, any signed-in account could drive progress through
 * any course, including unpublished ones.
 */
const isEnrolled = async (userId: string, courseId: string) => {
    const [row] = await db.select({ status: enrollments.status })
        .from(enrollments)
        .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
        .limit(1);
    return Boolean(row && row.status !== 'WITHDRAWN');
};

export const getModulesByCourse = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;

    if (!courseId) {
        return res.status(400).json({ message: 'Course ID is required' });
    }

    try {
        const userId = req.user?.id;
        console.log(`[Modules] Fetching for course: ${courseId}, User: ${userId}`);

        // Simple and robust query
        const courseModules = await db.select({
            id: modules.id,
            courseId: modules.courseId,
            title: modules.title,
            description: modules.description,
            video: modules.video,
            order: modules.order,
            // Check videoWatched via left join result
            videoWatched: sql<boolean>`COALESCE(${userModuleProgress.videoWatched}, false)`.mapWith(Boolean),
            // Check quizPassed via subquery (cleaner correlation)
            quizPassed: sql<boolean>`EXISTS (
                SELECT 1 FROM quiz_attempts qa
                JOIN quizzes q ON qa.quiz_id = q.id 
                WHERE q.module_id = ${modules.id} 
                AND qa.user_id = ${userId || sql`NULL`} 
                AND qa.passed = true
            )`.mapWith(Boolean),
            lessonCount: sql<number>`(SELECT COUNT(*) FROM lessons WHERE module_id = ${modules.id})`.mapWith(Number),
        })
            .from(modules)
            .leftJoin(userModuleProgress, and(
                eq(userModuleProgress.moduleId, modules.id),
                userId ? eq(userModuleProgress.userId, userId) : sql`false`
            ))
            .where(eq(modules.courseId, courseId))
            .orderBy(modules.order);

        console.log(`[Modules] Found ${courseModules.length} modules`);
        res.json(courseModules);
    } catch (error) {
        console.error('Fetch modules error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getLessonsByModule = async (req: AuthRequest, res: Response) => {
    const moduleId = req.params.moduleId as string;
    const userId = req.user?.id;
    try {
        const rows = await db.select({
            id: lessons.id, moduleId: lessons.moduleId, title: lessons.title, content: lessons.content,
            video: lessons.video, order: lessons.order, createdAt: lessons.createdAt,
            completed: sql<boolean>`COALESCE(${userLessonProgress.id} IS NOT NULL, false)`.mapWith(Boolean),
        }).from(lessons).leftJoin(userLessonProgress, and(
            eq(userLessonProgress.lessonId, lessons.id),
            userId ? eq(userLessonProgress.userId, userId) : sql`false`,
        )).where(eq(lessons.moduleId, moduleId)).orderBy(lessons.order);
        res.json(rows);
    } catch (error) {
        console.error('Fetch lessons error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const createLesson = async (req: AuthRequest, res: Response) => {
    const moduleId = req.params.moduleId as string;
    const { title, content, video } = req.body;
    if (!title || !content) return res.status(400).json({ message: 'Lesson title and content are required' });
    try {
        const [max] = await db.select({ value: sql<number>`MAX(${lessons.order})` }).from(lessons).where(eq(lessons.moduleId, moduleId));
        const [lesson] = await db.insert(lessons).values({ moduleId, title, content, video: video || null, order: Number(max?.value || 0) + 1 }).returning();
        res.status(201).json(lesson);
    } catch (error) {
        console.error('Create lesson error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const updateLesson = async (req: AuthRequest, res: Response) => {
    const lessonId = req.params.lessonId as string;
    const { title, content, video } = req.body;
    const [lesson] = await db.update(lessons).set({
        ...(title !== undefined ? { title } : {}), ...(content !== undefined ? { content } : {}), ...(video !== undefined ? { video } : {}),
    }).where(eq(lessons.id, lessonId)).returning();
    if (!lesson) return res.status(404).json({ message: 'Lesson not found' });
    res.json(lesson);
};

export const completeLesson = async (req: AuthRequest, res: Response) => {
    const lessonId = req.params.lessonId as string;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId)).limit(1);
    if (!lesson) return res.status(404).json({ message: 'Lesson not found' });

    const [parentModule] = await db.select({ courseId: modules.courseId })
        .from(modules).where(eq(modules.id, lesson.moduleId)).limit(1);
    if (!parentModule) return res.status(404).json({ message: 'Module not found' });
    if (req.user?.role !== 'ADMIN' && !(await isEnrolled(userId, parentModule.courseId))) {
        return res.status(403).json({ message: 'You are not enrolled in this course.' });
    }

    const ordered = await db.select().from(lessons).where(eq(lessons.moduleId, lesson.moduleId)).orderBy(lessons.order);
    const previousIds = ordered.filter(item => item.order < lesson.order).map(item => item.id);
    if (previousIds.length) {
        const completed = await db.select({ lessonId: userLessonProgress.lessonId }).from(userLessonProgress)
            .where(and(eq(userLessonProgress.userId, userId), inArray(userLessonProgress.lessonId, previousIds)));
        if (completed.length !== previousIds.length) return res.status(403).json({ message: 'Complete the previous lesson first' });
    }
    await db.insert(userLessonProgress).values({ userId, lessonId }).onConflictDoNothing();

    await checkAndGenerateCertificate(userId, parentModule.courseId)
        .catch((error: Error) => console.log('[CertCheck] not ready:', error.message));

    res.json({ message: 'Lesson completed' });
};

export const createModule = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const { title, description, video, questions: quizQuestions } = req.body;

    if (!courseId) {
        return res.status(400).json({ message: 'Course ID is required' });
    }

    if (!title) {
        return res.status(400).json({ message: 'Title is required' });
    }

    try {
        const newModule = await db.transaction(async (tx) => {
            // Get the current max order for this course's modules
            const [maxOrderResult] = await tx.select({ maxOrder: sql<number>`MAX(${modules.order})` })
                .from(modules)
                .where(eq(modules.courseId, courseId));
            const nextOrder = (maxOrderResult?.maxOrder || 0) + 1;

            const [createdModule] = await tx.insert(modules).values({
                courseId,
                title,
                description: description || null,
                video: video || null,
                order: nextOrder,
            }).returning();

            if (createdModule && quizQuestions && Array.isArray(quizQuestions) && quizQuestions.length > 0) {
                // Create a quiz for this module
                const [createdQuiz] = await tx.insert(quizzes).values({
                    moduleId: createdModule.id,
                    passMark: 70, // Default pass mark
                }).returning();

                // Insert questions
                if (createdQuiz) {
                    const questionsToInsert = quizQuestions.map((q: any) => ({
                        quizId: createdQuiz.id,
                        text: q.text,
                        type: q.type || 'MULTIPLE_CHOICE',
                        options: q.options, // Stored as JSONB
                        answerText: q.answerText || null,
                    }));

                    await tx.insert(questions).values(questionsToInsert);
                }
            }

            return createdModule;
        });

        // Tell the people actually enrolled in this course, not every account.
        if (newModule) {
            const enrolled = await db.select({ userId: enrollments.userId })
                .from(enrollments)
                .where(and(eq(enrollments.courseId, courseId), eq(enrollments.status, 'ACTIVE')));
            if (enrolled.length > 0) {
                await db.insert(notifications).values(enrolled.map((row) => ({
                    userId: row.userId,
                    title: 'New section added to your training',
                    message: `"${newModule.title}" was added to a course you are assigned.`,
                })));
            }
        }

        res.status(201).json(newModule);
    } catch (error) {
        console.error('Create module error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const updateModule = async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { title, description, video } = req.body;

    try {
        const updateData: any = {};
        if (title !== undefined) updateData.title = title;
        if (description !== undefined) updateData.description = description;
        if (video !== undefined) updateData.video = video;

        const moduleId = id as string;

        // Fetch old module data to check for file replacement
        const [oldModule] = await db.select().from(modules).where(eq(modules.id, moduleId)).limit(1);

        const [updatedModule] = await db.update(modules)
            .set(updateData)
            .where(eq(modules.id, moduleId))
            .returning();

        if (!updatedModule) {
            return res.status(404).json({ message: 'Module not found' });
        }

        // Cleanup old video if replaced
        if (video && oldModule?.video && oldModule.video !== video) {
            deleteFileFromUrl(oldModule.video);
        }

        res.json(updatedModule);
    } catch (error) {
        console.error('Update module error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const deleteModule = async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    try {
        const moduleId = id as string;

        // Fetch module first to get video
        const [moduleToDelete] = await db.select().from(modules).where(eq(modules.id, moduleId)).limit(1);

        if (!moduleToDelete) {
            return res.status(404).json({ message: 'Module not found' });
        }

        // Delete dependencies first: questions, quizzes, lessons
        const [moduleQuiz] = await db.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.moduleId, moduleId));

        if (moduleQuiz) {
            await db.delete(questions).where(eq(questions.quizId, moduleQuiz.id));
            await db.delete(quizzes).where(eq(quizzes.id, moduleQuiz.id));
        }

        await db.delete(lessons).where(eq(lessons.moduleId, moduleId));

        // Delete module
        await db.delete(modules).where(eq(modules.id, moduleId));

        // Delete the module video
        if (moduleToDelete.video) {
            deleteFileFromUrl(moduleToDelete.video);
        }

        res.json({ message: 'Module deleted successfully' });
    } catch (error) {
        console.error('Delete module error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const getModuleQuiz = async (req: AuthRequest, res: Response) => {
    const moduleId = req.params.id as string;

    try {
        const [quiz] = await db.select().from(quizzes).where(eq(quizzes.moduleId, moduleId));
        if (!quiz) {
            return res.status(404).json({ message: 'Quiz not found for this module.' });
        }

        const quizQuestions = await db.select().from(questions).where(eq(questions.quizId, quiz.id));

        // Correct answers must never be sent to a learner.  The client only receives
        // the question and the selectable option text; scoring happens on the server.
        const isAdmin = req.user?.role === 'ADMIN';
        const safeQuestions = quizQuestions.map((question) => ({
            ...question,
            answerText: isAdmin ? question.answerText : null,
            options: isAdmin
                ? question.options
                : Array.isArray(question.options)
                    ? question.options.map((option: any) => ({ id: option.id, text: option.text }))
                    : question.options,
        }));

        res.json({ ...quiz, questions: safeQuestions });
    } catch (error) {
        console.error('Fetch quiz error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const submitModuleQuiz = async (req: AuthRequest, res: Response) => {
    const moduleId = req.params.id as string;
    const userId = req.user?.id;
    const { answers } = req.body;

    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    try {
        const [quiz] = await db.select().from(quizzes).where(eq(quizzes.moduleId, moduleId));
        if (!quiz) {
            return res.status(404).json({ message: 'Quiz not found for this module.' });
        }

        const [module] = await db.select({ courseId: modules.courseId, video: modules.video })
            .from(modules)
            .where(eq(modules.id, moduleId))
            .limit(1);
        if (!module) return res.status(404).json({ message: 'Module not found.' });

        if (req.user?.role !== 'ADMIN' && !(await isEnrolled(userId, module.courseId))) {
            return res.status(403).json({ message: 'You are not enrolled in this course.' });
        }

        // A module assessment is only available after its ordered lesson flow is complete.
        const moduleLessons = await db.select({ id: lessons.id }).from(lessons)
            .where(eq(lessons.moduleId, moduleId));
        if (moduleLessons.length > 0) {
            const completedLessons = await db.select({ lessonId: userLessonProgress.lessonId })
                .from(userLessonProgress)
                .where(and(
                    eq(userLessonProgress.userId, userId),
                    inArray(userLessonProgress.lessonId, moduleLessons.map((lesson) => lesson.id)),
                ));
            if (completedLessons.length !== moduleLessons.length) {
                return res.status(403).json({ message: 'Complete every lesson in this module before taking its quiz.' });
            }
        } else if (module.video) {
            const [progress] = await db.select({ videoWatched: userModuleProgress.videoWatched })
                .from(userModuleProgress)
                .where(and(
                    eq(userModuleProgress.userId, userId),
                    eq(userModuleProgress.moduleId, moduleId),
                ))
                .limit(1);
            if (!progress?.videoWatched) {
                return res.status(403).json({ message: 'Complete the module video before taking its quiz.' });
            }
        }

        const quizQuestions = await db.select().from(questions).where(eq(questions.quizId, quiz.id));
        if (quizQuestions.length === 0) {
            return res.status(400).json({ message: 'This quiz has no questions yet.' });
        }

        const selectedAnswer = (questionId: string) => {
            if (Array.isArray(answers)) {
                const item = answers.find((answer: any) => answer?.questionId === questionId || answer?.id === questionId);
                return item?.optionId ?? item?.answerId ?? item?.selectedOptionId ?? item?.value;
            }
            return answers?.[questionId];
        };

        const correctAnswers = quizQuestions.reduce((total, question) => {
            const options = Array.isArray(question.options) ? question.options as any[] : [];
            const correctOptionIds = options.filter((option) => option?.isCorrect).map((option) => String(option.id));
            const answer = selectedAnswer(question.id);
            const selectedIds = (Array.isArray(answer) ? answer : [answer]).filter(Boolean).map(String).sort();
            return total + Number(
                correctOptionIds.length > 0 &&
                selectedIds.length === correctOptionIds.length &&
                selectedIds.every((id, index) => id === correctOptionIds.sort()[index]),
            );
        }, 0);
        const score = Math.round((correctAnswers / quizQuestions.length) * 100);
        const hasPassed = score >= quiz.passMark;

        // 1. Log this attempt
        const [attempt] = await db.insert(quizAttempts).values({
            quizId: quiz.id,
            userId,
            score,
            passed: hasPassed,
            answers: answers || {},
        }).returning();

        // 2. Logic for Failure & Re-take limit (5 Strikes)
        let wasReset = false;
        if (!hasPassed) {
            // Count total attempts for THIS quiz for THIS user
            const [totalAttemptsResult] = await db.select({ value: count() })
                .from(quizAttempts)
                .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.quizId, quiz.id)));
            
            const attemptsCount = Number(totalAttemptsResult?.value || 0);
            console.log(`[Quiz] user ${userId} failed attempt #${attemptsCount} of ${quiz.maxAttempts} for quiz ${quiz.id}`);

            if (attemptsCount >= quiz.maxAttempts) {
                console.log(`[Quiz] 5 STRIKES REACHED. Wiping course progress for user ${userId}`);
                wasReset = true;
                
                // Find the course ID for this module
                const [mod] = await db.select({ courseId: modules.courseId }).from(modules).where(eq(modules.id, moduleId)).limit(1);
                
                if (mod) {
                    const courseId = mod.courseId;
                    // Get all modules for this course
                    const courseModules = await db.select({ id: modules.id }).from(modules).where(eq(modules.courseId, courseId));
                    const modIds = courseModules.map(m => m.id);

                    if (modIds.length > 0) {
                        // A. Delete Progress
                        await db.delete(userModuleProgress).where(and(
                            eq(userModuleProgress.userId, userId),
                            inArray(userModuleProgress.moduleId, modIds)
                        ));

                        // B. Delete Quiz Attempts for the whole course
                        const courseQuizzes = await db.select({ id: quizzes.id }).from(quizzes).where(inArray(quizzes.moduleId, modIds));
                        const qIds = courseQuizzes.map(q => q.id);
                        if (qIds.length > 0) {
                            await db.delete(quizAttempts).where(and(
                                eq(quizAttempts.userId, userId),
                                inArray(quizAttempts.quizId, qIds)
                            ));
                        }
                    }

                    // Create a notification for the reset
                    await db.insert(notifications).values({
                        userId,
                        title: 'Training Reset',
                        message: `You reached the maximum of ${quiz.maxAttempts} attempts. Your progress for this course has been reset — start again from the first module.`,
                    });
                }
            }
        }

        if (hasPassed) {
            // Passing the assessment does NOT stand in for watching the video.
            // The previous build set videoWatched here, which let a learner skip
            // the content entirely and still earn a certificate.
            try {
                await checkAndGenerateCertificate(userId, module.courseId);
            } catch (certError) {
                // Not yet eligible is the normal case, not a failure.
                console.log('[Quiz] certificate not ready:', (certError as Error).message);
            }
        }

        res.json({ ...attempt, wasReset });
    } catch (error) {
        console.error('Submit quiz error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

export const updateModuleQuiz = async (req: AuthRequest, res: Response) => {
    const moduleId = req.params.id as string;
    const { questions: submitted, passMark, maxAttempts } = req.body || {};

    if (!Array.isArray(submitted) || submitted.length === 0) {
        return res.status(400).json({ message: 'A quiz needs at least one question.' });
    }

    // Verge issues certificates against 80. Accepting a lower bar here would
    // let an assessment certify comprehension the certificate then overstates.
    const requestedPassMark = passMark === undefined ? 80 : Number(passMark);
    if (!Number.isInteger(requestedPassMark) || requestedPassMark < 80 || requestedPassMark > 100) {
        return res.status(400).json({ message: 'Pass mark must be a whole number between 80 and 100.' });
    }

    const requestedAttempts = maxAttempts === undefined ? 5 : Number(maxAttempts);
    if (!Number.isInteger(requestedAttempts) || requestedAttempts < 1 || requestedAttempts > 20) {
        return res.status(400).json({ message: 'Attempts must be a whole number between 1 and 20.' });
    }

    // Validate everything before writing: the transaction below clears the
    // existing question bank first, so a payload rejected halfway through
    // would leave the module with no assessment at all.
    const prepared: {
        text: string;
        type: 'MULTIPLE_CHOICE' | 'TRUE_OR_FALSE';
        options: { id: string; text: string; isCorrect: boolean }[];
        answerText: string | null;
    }[] = [];

    for (const [index, question] of submitted.entries()) {
        const position = index + 1;
        const text = String(question?.text ?? '').trim();
        if (!text) return res.status(400).json({ message: `Question ${position} has no text.` });

        const type = question?.type === 'TRUE_OR_FALSE' ? ('TRUE_OR_FALSE' as const) : ('MULTIPLE_CHOICE' as const);

        const options = (Array.isArray(question?.options) ? question.options : [])
            .map((option: any, optionIndex: number) => ({
                id: String(option?.id ?? `o${optionIndex + 1}`),
                text: String(option?.text ?? '').trim(),
                isCorrect: Boolean(option?.isCorrect),
            }))
            .filter((option: { text: string }) => option.text);

        if (options.length < 2) {
            return res.status(400).json({ message: `Question ${position} needs at least two answer options.` });
        }
        if (!options.some((option: { isCorrect: boolean }) => option.isCorrect)) {
            return res.status(400).json({ message: `Question ${position} has no correct answer marked.` });
        }
        // An attempt records the option id it chose. Duplicates would make a
        // stored answer ambiguous when that attempt is read back as evidence.
        if (new Set(options.map((option: { id: string }) => option.id)).size !== options.length) {
            return res.status(400).json({ message: `Question ${position} has two options sharing an id.` });
        }

        prepared.push({
            text,
            type,
            options,
            answerText: question?.answerText ? String(question.answerText).trim() : null,
        });
    }

    try {
        await db.transaction(async (tx) => {
            let [quiz] = await tx.select().from(quizzes).where(eq(quizzes.moduleId, moduleId));

            if (!quiz) {
                const [created] = await tx.insert(quizzes).values({
                    moduleId,
                    passMark: requestedPassMark,
                    maxAttempts: requestedAttempts,
                }).returning();
                quiz = created;
            } else {
                await tx.update(quizzes)
                    .set({ passMark: requestedPassMark, maxAttempts: requestedAttempts })
                    .where(eq(quizzes.id, quiz.id));
            }

            // Past attempts are deliberately left in place. They record what a
            // learner answered on the day against the bank as it then stood,
            // and editing the questions later does not change that history.
            await tx.delete(questions).where(eq(questions.quizId, quiz!.id));
            await tx.insert(questions).values(prepared.map((q) => ({ ...q, quizId: quiz!.id })));
        });

        await recordAudit(req, {
            action: 'course.quiz.updated',
            entityType: 'module',
            entityId: moduleId,
            detail: { questionCount: prepared.length, passMark: requestedPassMark, maxAttempts: requestedAttempts },
        });

        return res.json({
            message: 'Assessment saved.',
            questionCount: prepared.length,
            passMark: requestedPassMark,
            maxAttempts: requestedAttempts,
        });
    } catch (error) {
        console.error('Update quiz error:', error);
        return res.status(500).json({ message: 'Internal server error' });
    }
};
