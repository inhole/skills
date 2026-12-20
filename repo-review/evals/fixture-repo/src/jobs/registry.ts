import fs from 'node:fs';
import cron from 'node-cron';
import { parse } from 'yaml';
import * as points from './expirePoints';
import * as enrollment from './enrollmentSync';
import * as stats from '../services/stats';
import { logger } from '../services/logger';

const handlers: Record<string, () => Promise<void>> = { ...points, ...enrollment, ...stats } as any;

export function startJobs() {
  const jobs = parse(fs.readFileSync('config/jobs.yaml', 'utf8')) as { name: string; cron: string; handler: string }[];
  for (const job of jobs) {
    const fn = handlers[job.handler];
    if (!fn) throw new Error(`unknown job handler ${job.handler}`);
    cron.schedule(job.cron, () => fn().catch(e => logger.error('job failed', { job: job.name, message: e.message })));
  }
}
