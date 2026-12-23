export const ROLES = { admin: 'Administrator', officer: 'Records officer', manager: 'Manager', employee: 'Employee' } as const;
export type Role = keyof typeof ROLES;
export const PRIORITIES = ['Critical', 'Important', 'Normal', 'Low'] as const;
export const TASK_STATUSES = {
  assigned: 'Assigned', in_progress: 'In progress', submitted: 'Awaiting review',
  completed: 'Completed', evaluated: 'Evaluated', archived: 'Archived', cancelled: 'Cancelled',
} as const;
export type TaskStatus = keyof typeof TASK_STATUSES;

/** Who may move a task where, backwards as well as forwards. Evaluated tasks are part of the record. */
export function canMoveTask(from: TaskStatus, to: TaskStatus, mine: boolean, review: boolean): boolean {
  const open = ['assigned', 'in_progress', 'submitted'].includes(from);
  const reopen = review && from === 'completed';
  if (to === 'assigned') return (review && (open || reopen) && from !== to) || (mine && from === 'in_progress');
  if (to === 'in_progress') return ((mine || review) && open) || reopen;
  if (to === 'submitted') return ((mine || review) && ['assigned', 'in_progress'].includes(from)) || reopen;
  if (to === 'completed' || to === 'cancelled') return review && open;
  return false;
}
export const APPRAISAL_STATUSES = {
  draft: 'Draft', submitted: 'Awaiting confirmation', returned: 'Returned to manager', confirmed: 'Confirmed',
} as const;
export type AppraisalStatus = keyof typeof APPRAISAL_STATUSES;

/** The twenty annual appraisal criteria, each scored 0 to 5 (total 100). */
export const CRITERIA = [
  'Attitude', 'Work potential', 'Communication skills', 'Eagerness to learn', 'Teamwork',
  'Leadership', 'Independent work', 'Work under pressure', 'Attendance', 'Working to deadlines',
  'Responsibility', 'Productivity', 'Creativity', 'Technical skills', 'Problem solving',
  'Initiative', 'Co-worker relationships', 'Honesty', 'Dependability', 'Punctuality',
] as const;
export const SCALE = ['Not eligible for consideration', 'Deficient', 'Below standard', 'Meets expectation', 'Above standard', 'Outstanding'] as const;

/** Task evaluation: the six measures and their maximum marks total 100. */
export const TASK_MEASURES = [
  { key: 'independent', label: 'Independent work', max: 20 },
  { key: 'criteria', label: 'Performed according to criteria', max: 20 },
  { key: 'quality', label: 'Quality of the work', max: 20 },
  { key: 'cooperation', label: 'Co-operation', max: 10 },
] as const;
export const DEADLINE_MARKS = 10;
export const DONE_STEPS = [20, 40, 60, 80, 100] as const;
export const RATING_LABELS = ['Not eligible', 'Below standard', 'Meets expectation', 'Above standard', 'Outstanding'] as const;
/** Ratings 0..4 map to these fractions of a measure's maximum: 0, 25%, 50%, 75%, 100%. */
export const taskMarks = (rating: number, max: number) => (max / 4) * rating;
export const taskTotal = (e: { onDeadline: boolean; donePct: number; independent: number; criteria: number; quality: number; cooperation: number }) =>
  Math.round((e.onDeadline ? DEADLINE_MARKS : 0) + e.donePct / 5 +
    TASK_MEASURES.reduce((sum, m) => sum + taskMarks(e[m.key], m.max), 0));

export const grade = (total: number) =>
  total >= 85 ? 'Outstanding' : total >= 70 ? 'Above standard' : total >= 55 ? 'Meets expectation' : total >= 40 ? 'Below standard' : 'Needs improvement';

export const CONFIDENTIALITY = { public: 'Public', internal: 'Internal', confidential: 'Confidential', restricted: 'Restricted' } as const;
export type Confidentiality = keyof typeof CONFIDENTIALITY;
export const RECORD_STATUSES = { pending: 'Awaiting verification', active: 'Active', disposed: 'Disposed' } as const;
export type RecordStatus = keyof typeof RECORD_STATUSES;
export const EDUCATION_LEVELS = ['Postgraduate', 'Undergraduate', 'Diploma', 'Advanced level', 'Ordinary level', 'Professional'] as const;
export const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'] as const;
export const UPLOAD_TYPES = ['.pdf', '.docx', '.xlsx', '.pptx', '.txt', '.csv', '.png', '.jpg', '.jpeg'];

export function passwordProblem(p: string) {
  if (p.length < 8 || p.length > 100) return 'Use 8 to 100 characters.';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'Include a lower-case letter, a capital letter and a number.';
  return '';
}

export interface User {
  id: number; username: string; role: Role; firstName: string; lastName: string; email: string; code: string;
  departmentId: number | null; department: string | null; designation: string; managerId: number | null;
  photo: boolean; active: boolean; mustChange: boolean; emailNotifications: boolean;
}
