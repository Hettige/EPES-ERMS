import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { config } from './config.ts';

const id = 'id INT AUTO_INCREMENT PRIMARY KEY';
const created = 'created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP';
const ref = (column: string, table: string, extra = '') => `FOREIGN KEY (${column}) REFERENCES ${table}(id) ${extra}`;

const schema = [
  `departments (${id}, name VARCHAR(80) NOT NULL UNIQUE)`,
  `users (${id}, username VARCHAR(40) NOT NULL UNIQUE, password_hash VARCHAR(200) NOT NULL,
    role VARCHAR(10) NOT NULL, first_name VARCHAR(60) NOT NULL, last_name VARCHAR(60) NOT NULL,
    code VARCHAR(20) NOT NULL UNIQUE, email VARCHAR(120) NOT NULL DEFAULT '', department_id INT NULL,
    designation VARCHAR(80) NOT NULL DEFAULT '', manager_id INT NULL, gender VARCHAR(20) NOT NULL DEFAULT '',
    phone VARCHAR(20) NOT NULL DEFAULT '', address VARCHAR(200) NOT NULL DEFAULT '', joined_on DATE NULL,
    photo VARCHAR(80) NOT NULL DEFAULT '', active TINYINT NOT NULL DEFAULT 1, inactive_reason VARCHAR(200) NOT NULL DEFAULT '',
    must_change TINYINT NOT NULL DEFAULT 0, email_notifications TINYINT NOT NULL DEFAULT 1, ${created},
    ${ref('department_id', 'departments')}, ${ref('manager_id', 'users')})`,
  `sessions (token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at BIGINT NOT NULL, ${ref('user_id', 'users', 'ON DELETE CASCADE')})`,
  `reset_tokens (token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at BIGINT NOT NULL, ${ref('user_id', 'users', 'ON DELETE CASCADE')})`,
  `education (${id}, user_id INT NOT NULL, level VARCHAR(30) NOT NULL, course VARCHAR(120) NOT NULL,
    institute VARCHAR(120) NOT NULL, year INT NOT NULL, grade VARCHAR(30) NOT NULL DEFAULT '', ${ref('user_id', 'users', 'ON DELETE CASCADE')})`,
  `experience (${id}, user_id INT NOT NULL, employer VARCHAR(120) NOT NULL, designation VARCHAR(80) NOT NULL,
    salary VARCHAR(40) NOT NULL DEFAULT '', from_year INT NOT NULL, to_year INT NULL, ${ref('user_id', 'users', 'ON DELETE CASCADE')})`,
  `cycles (${id}, name VARCHAR(80) NOT NULL UNIQUE, start_date DATE NOT NULL, end_date DATE NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'open')`,
  `tasks (${id}, title VARCHAR(120) NOT NULL, description VARCHAR(2000) NOT NULL, priority VARCHAR(12) NOT NULL,
    assignee_id INT NOT NULL, assigner_id INT NOT NULL, start_date DATE NOT NULL, due_date DATE NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'assigned', progress INT NOT NULL DEFAULT 0, completed_on DATE NULL, ${created},
    ${ref('assignee_id', 'users')}, ${ref('assigner_id', 'users')})`,
  `task_notes (${id}, task_id INT NOT NULL, user_id INT NOT NULL, text VARCHAR(1000) NOT NULL, ${created},
    ${ref('task_id', 'tasks', 'ON DELETE CASCADE')}, ${ref('user_id', 'users')})`,
  `task_evaluations (task_id INT PRIMARY KEY, on_deadline TINYINT NOT NULL, independent INT NOT NULL, criteria INT NOT NULL,
    quality INT NOT NULL, cooperation INT NOT NULL, done_pct INT NOT NULL, total INT NOT NULL, feedback VARCHAR(2000) NOT NULL,
    evaluator_id INT NOT NULL, evaluated_on DATE NOT NULL,
    ${ref('evaluator_id', 'users')}, FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE)`,
  `appraisals (${id}, cycle_id INT NOT NULL, user_id INT NOT NULL, evaluator_id INT NULL, scores VARCHAR(100) NOT NULL DEFAULT '',
    total INT NOT NULL DEFAULT 0, comment VARCHAR(2000) NOT NULL DEFAULT '', status VARCHAR(10) NOT NULL DEFAULT 'draft',
    self_scores VARCHAR(100) NOT NULL DEFAULT '', self_comment VARCHAR(2000) NOT NULL DEFAULT '',
    return_reason VARCHAR(500) NOT NULL DEFAULT '', confirmed_by INT NULL, confirmed_on DATE NULL,
    acknowledged_on DATE NULL, ack_comment VARCHAR(1000) NOT NULL DEFAULT '', UNIQUE (cycle_id, user_id),
    ${ref('cycle_id', 'cycles')}, ${ref('user_id', 'users')}, ${ref('evaluator_id', 'users')}, ${ref('confirmed_by', 'users')})`,
  `categories (${id}, code VARCHAR(12) NOT NULL UNIQUE, name VARCHAR(80) NOT NULL, retention_years INT NOT NULL,
    description VARCHAR(300) NOT NULL DEFAULT '')`,
  `records (${id}, title VARCHAR(150) NOT NULL, description VARCHAR(1000) NOT NULL DEFAULT '', category_id INT NOT NULL,
    owner_id INT NULL, confidentiality VARCHAR(12) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'active',
    tags VARCHAR(200) NOT NULL DEFAULT '', record_date DATE NOT NULL, legal_hold TINYINT NOT NULL DEFAULT 0,
    created_by INT NOT NULL, disposed_on DATE NULL, disposal_reason VARCHAR(300) NOT NULL DEFAULT '', ${created},
    ${ref('category_id', 'categories')}, ${ref('owner_id', 'users')}, ${ref('created_by', 'users')})`,
  `record_versions (${id}, record_id INT NOT NULL, version INT NOT NULL, file_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(80) NOT NULL, size INT NOT NULL, sha256 CHAR(64) NOT NULL, note VARCHAR(300) NOT NULL DEFAULT '',
    uploaded_by INT NOT NULL, ${created}, UNIQUE (record_id, version),
    ${ref('record_id', 'records', 'ON DELETE CASCADE')}, ${ref('uploaded_by', 'users')})`,
  `events (${id}, title VARCHAR(120) NOT NULL, event_date DATE NOT NULL, event_time VARCHAR(5) NOT NULL DEFAULT '',
    location VARCHAR(120) NOT NULL DEFAULT '', description VARCHAR(500) NOT NULL DEFAULT '', department_id INT NULL,
    created_by INT NOT NULL, ${ref('department_id', 'departments')}, ${ref('created_by', 'users')})`,
  `access_requests (${id}, first_name VARCHAR(60) NOT NULL, last_name VARCHAR(60) NOT NULL, email VARCHAR(120) NOT NULL,
    message VARCHAR(500) NOT NULL DEFAULT '', status VARCHAR(10) NOT NULL DEFAULT 'new', ${created})`,
  `notifications (${id}, user_id INT NOT NULL, text VARCHAR(300) NOT NULL, link VARCHAR(120) NOT NULL,
    is_read TINYINT NOT NULL DEFAULT 0, dedupe VARCHAR(80) NULL, ${created}, UNIQUE (user_id, dedupe),
    ${ref('user_id', 'users', 'ON DELETE CASCADE')})`,
  `email_outbox (${id}, to_email VARCHAR(120) NOT NULL, subject VARCHAR(200) NOT NULL, body VARCHAR(600) NOT NULL,
    link VARCHAR(200) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'queued', attempts INT NOT NULL DEFAULT 0,
    error VARCHAR(300) NOT NULL DEFAULT '', sent_at DATETIME NULL, ${created})`,
  `audit_log (${id}, user_id INT NULL, action VARCHAR(40) NOT NULL, entity VARCHAR(20) NOT NULL DEFAULT '',
    entity_id INT NULL, detail VARCHAR(300) NOT NULL, ${created}, INDEX (entity, entity_id))`,
];

type Params = unknown[];
export interface Db {
  all<T = any>(sql: string, params?: Params): Promise<T[]>;
  one<T = any>(sql: string, params?: Params): Promise<T | undefined>;
  run(sql: string, params?: Params): Promise<ResultSetHeader>;
}
const wrap = (r: Pool | PoolConnection): Db => ({
  async all<T>(sql: string, params: Params = []) { return (await r.query(sql, params))[0] as T[]; },
  async one<T>(sql: string, params: Params = []) { return ((await r.query(sql, params))[0] as T[])[0]; },
  async run(sql: string, params: Params = []) { return (await r.query(sql, params))[0] as ResultSetHeader; },
});

let pool: Pool;
export let db: Db;

/** Creates the database and tables when they do not exist, then opens the pool. */
export async function initDb() {
  const { database, ...server } = config.db;
  if (!/^\w+$/.test(database)) throw new Error('DB_NAME may contain only letters, numbers and underscores.');
  const boot = await mysql.createConnection(server);
  await boot.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
  await boot.end();
  pool = mysql.createPool({ ...config.db, dateStrings: true, connectionLimit: 10 });
  for (const table of schema) await pool.query(`CREATE TABLE IF NOT EXISTS ${table} ENGINE=InnoDB`);
  db = wrap(pool);
}

export async function transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(wrap(conn));
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
export const closeDb = () => pool.end();
