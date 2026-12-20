export const logger = {
  info: (msg: string, meta: object = {}) => console.log(JSON.stringify({ level: 'INFO', msg, ...meta })),
  warn: (msg: string, meta: object = {}) => console.log(JSON.stringify({ level: 'WARN', msg, ...meta })),
  error: (msg: string, meta: object = {}) => console.error(JSON.stringify({ level: 'ERROR', msg, ...meta })),
};
