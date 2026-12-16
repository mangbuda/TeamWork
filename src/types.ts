export type SessionRole = 'admin' | 'member';

export interface Member {
  id: number;
  name: string;
  role: string;
  avatar_url: string;
  color: string;
  is_active: number;
  is_admin?: number;
  created_at: string;
}

export interface Client {
  id: number;
  name: string;
  code: string;
  color: string;
  description: string;
  created_at: string;
  task_count?: number;
}

export type TaskStatus = 'Todo' | 'In Progress' | 'Done' | 'Blocked';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface Task {
  id: number;
  member_id: number;
  client_id: number | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  start_date: string;
  end_date: string;
  has_target_range: number;
  include_weekend?: number;
  target_value?: number | null;
  progress_value?: number | null;
  plan_mandays?: number | null;
  effort_mandays?: number | null;
  created_at: string;
  updated_at: string;
  member_name?: string;
  member_avatar?: string;
  member_is_active?: number;
  member_is_admin?: number;
  client_name?: string | null;
  client_code?: string | null;
  client_color?: string | null;
}

export interface MonthlyDashboardData {
  year: number;
  month: number;
  today: string;
  monthStart: string;
  monthEnd: string;
  members: Member[];
  todayTasks: Task[];
  monthTasks: Task[];
}

export interface YearlyDashboardData {
  year: number;
  members: Member[];
  tasks: Task[];
}
