import { Router } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from '../auth/auth.middleware';
import { getDashboardSummary, getContentCourses, getContentTopics, listExams } from './content.controller';
import { listQuestions, getQuestionById, createQuestion, updateQuestion, deleteQuestion, getQuestionsSummary, bulkApproveQuestions, bulkDeleteQuestions } from './questions.controller';
import { listSubjects, createSubject, updateSubject } from './subjects.controller';
import { uploadMedia, deleteMedia } from './media.controller';
import { downloadTemplate, submitQuestionImportJob, getImportJobStatus } from './import.controller';
import {
  createExam,
  deleteExam,
  getAvailableQuestionCounts,
  getExamAccessCode,
  getExamById,
  regenerateExamAccessCode,
  saveExamDraft,
  submitExamForModeration,
  updateExam,
} from './exams.controller';
import { getQuestionSubmissions, reviewQuestionVersion } from './moderation.controller';
import { getExamResults, exportExamResultsCsv, getContentAttemptScript } from './results.controller';

export const contentRouter = Router();

/**
 * Import accepts documents (office, PDF, plain text) and photos/screenshots of
 * a paper. Browsers disagree about the mimetype of .doc/.md/.rtf, so the
 * extension is the authoritative check and the mimetype list is permissive.
 */
const ALLOWED_IMPORT_TYPES = new Set([
  'text/csv',
  'text/plain',
  'text/markdown',
  'text/rtf',
  'application/rtf',
  'application/csv',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/octet-stream',
]);

const IMPORT_EXTENSIONS = /\.(csv|xlsx|xls|docx|doc|pdf|txt|md|rtf|jpg|jpeg|png|webp)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!IMPORT_EXTENSIONS.test(file.originalname) || !ALLOWED_IMPORT_TYPES.has(file.mimetype)) {
      return callback(
        new Error(
          'Unsupported file type. Upload CSV, XLSX/XLS, DOCX/DOC, PDF, TXT/MD/RTF, or a JPG/PNG/WebP photo.',
        ),
      );
    }
    callback(null, true);
  },
});

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      return callback(new Error('Only JPG, PNG, WebP or GIF images are supported.'));
    }
    callback(null, true);
  },
});

contentRouter.use(requireAuth, requireRole('ADMIN'), (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

contentRouter.get('/dashboard/summary', getDashboardSummary);
contentRouter.get('/courses', getContentCourses);
contentRouter.get('/topics', getContentTopics);

// Subjects are the non-university escape hatch (school, entrance, external).
contentRouter.get('/subjects', listSubjects);
contentRouter.post('/subjects', createSubject);
contentRouter.patch('/subjects/:id', updateSubject);

// Question photos. GET /media/:id is mounted publicly in main.ts.
contentRouter.post('/media', imageUpload.single('file'), uploadMedia);
contentRouter.delete('/media/:id', deleteMedia);

contentRouter.get('/exams', listExams);
contentRouter.post('/exams', createExam);
contentRouter.get('/exams/:id', getExamById);
contentRouter.get('/exams/:id/access-code', getExamAccessCode);
contentRouter.post('/exams/:id/access-code', regenerateExamAccessCode);
contentRouter.patch('/exams/:id', updateExam);
contentRouter.delete('/exams/:id', deleteExam);

contentRouter.get('/questions/summary', getQuestionsSummary);
contentRouter.get('/questions', listQuestions);
contentRouter.get('/questions/template', downloadTemplate);
contentRouter.get('/questions/available', getAvailableQuestionCounts);
contentRouter.post('/questions', createQuestion);
contentRouter.post('/questions/bulk-approve', bulkApproveQuestions);
contentRouter.post('/questions/bulk-delete', bulkDeleteQuestions);
contentRouter.post('/questions/import', upload.single('file'), submitQuestionImportJob);
contentRouter.get('/questions/import/:jobId', getImportJobStatus);
contentRouter.get('/questions/:id', getQuestionById);
contentRouter.patch('/questions/:id', updateQuestion);
contentRouter.delete('/questions/:id', deleteQuestion);

contentRouter.post('/exams/:id/save-draft', saveExamDraft);
contentRouter.post('/exams/:id/submit', submitExamForModeration);
contentRouter.get('/moderation/submissions', getQuestionSubmissions);
contentRouter.post('/moderation/submissions/:id/review', reviewQuestionVersion);
contentRouter.get('/exams/:id/results', getExamResults);
contentRouter.get('/exams/:id/results/export/csv', exportExamResultsCsv);
contentRouter.get('/results/attempts/:attemptId/script', getContentAttemptScript);
