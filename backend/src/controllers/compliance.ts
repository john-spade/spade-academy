import { db } from '../db/index.js';
import { companyQuestions, courses, trainingRecords, users } from '../db/schema.js';
import { and, desc, eq } from 'drizzle-orm';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.js';

export const getCourseCompliance = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const [course] = await db.select({
        id: courses.id, title: courses.title, requiresAnnualRetraining: courses.requiresAnnualRetraining,
        renewalMonths: courses.renewalMonths, planVersion: courses.planVersion,
        trainingSummary: courses.trainingSummary,
        trainingFacilitatorName: courses.trainingFacilitatorName,
        trainingFacilitatorQualifications: courses.trainingFacilitatorQualifications,
        companyContactName: courses.companyContactName, companyContactTitle: courses.companyContactTitle,
        companyContactMethod: courses.companyContactMethod,
    }).from(courses).where(eq(courses.id, courseId)).limit(1);
    if (!course) return res.status(404).json({ message: 'Course not found' });

    const where = req.user?.role === 'ADMIN'
        ? eq(companyQuestions.courseId, courseId)
        : and(eq(companyQuestions.courseId, courseId), eq(companyQuestions.userId, userId));
    const questions = await db.select({
        id: companyQuestions.id, question: companyQuestions.question, status: companyQuestions.status,
        response: companyQuestions.response, askedAt: companyQuestions.askedAt, respondedAt: companyQuestions.respondedAt,
        learnerName: users.fullName,
    }).from(companyQuestions).innerJoin(users, eq(companyQuestions.userId, users.id)).where(where).orderBy(desc(companyQuestions.askedAt));
    res.json({ course, questions });
};

export const askCompanyQuestion = async (req: AuthRequest, res: Response) => {
    const courseId = req.params.courseId as string;
    const userId = req.user?.id;
    const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    if (!question) return res.status(400).json({ message: 'A question is required' });
    const [created] = await db.insert(companyQuestions).values({ courseId, userId, question }).returning();
    res.status(201).json(created);
};

export const answerCompanyQuestion = async (req: AuthRequest, res: Response) => {
    const questionId = req.params.questionId as string;
    const responderId = req.user?.id;
    const response = typeof req.body.response === 'string' ? req.body.response.trim() : '';
    if (!responderId) return res.status(401).json({ message: 'Unauthorized' });
    if (!response) return res.status(400).json({ message: 'A response is required' });
    const [updated] = await db.update(companyQuestions).set({
        response, status: 'ANSWERED', respondedByUserId: responderId, respondedAt: new Date(),
    }).where(eq(companyQuestions.id, questionId)).returning();
    if (!updated) return res.status(404).json({ message: 'Question not found' });
    res.json(updated);
};

export const getTrainingRecords = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    const records = await db.select().from(trainingRecords)
        .where(req.user?.role === 'ADMIN' ? undefined : eq(trainingRecords.userId, userId))
        .orderBy(desc(trainingRecords.completedAt));
    res.json(records);
};
