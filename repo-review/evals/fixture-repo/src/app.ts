import express from 'express';
import cookieParser from 'cookie-parser';
import { flags } from './config/flags';
import { requireLogin, requireAdmin } from './middleware/auth';
import orders from './routes/orders';
import checkout from './routes/checkout';
import courses from './routes/courses';
import categories from './routes/categories';
import enrollments from './routes/enrollments';
import coupons from './routes/coupons';
import refunds from './routes/refunds';
import auth from './routes/auth';
import gifts from './routes/gifts';
import partner from './routes/partner';
import internal from './routes/internal';
import pgHook from './routes/hooks/pg';
import videoHook from './routes/hooks/video';
import adminMembers from './routes/admin/members';
import adminNotices from './routes/admin/notices';
import adminReports from './routes/admin/reports';
import { startJobs } from './jobs/registry';

const app = express();
app.use('/hooks', express.raw({ type: '*/*', limit: '64kb' }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use('/api/auth', auth);
app.use('/api/courses', courses);
app.use('/api/categories', categories);
app.use('/api/orders', requireLogin, orders);
app.use('/api/checkout', requireLogin, checkout);
app.use('/api/enrollments', requireLogin, enrollments);
app.use('/api/coupons', requireLogin, coupons);
app.use('/api/refunds', requireLogin, refunds);
if (flags.giftEnabled) app.use('/api/gifts', requireLogin, gifts);
if (flags.partnerApi) app.use('/partner', partner);
app.use('/api/internal', internal); // 내부망 전용: 로드밸런서 밖에서는 닿지 않는다
app.use('/hooks/pg', pgHook);
app.use('/hooks/video', videoHook);
app.use('/api/admin', requireLogin, requireAdmin, adminMembers, adminNotices, adminReports);

if (process.env.RUN_JOBS === 'true') startJobs(); // 예약 작업은 작업 전용 컨테이너(한 대)에서만
app.listen(Number(process.env.PORT ?? 8080));
