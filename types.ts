export type UserRole = 'student' | 'teacher' | 'parent' | 'school_admin' | 'global_admin';

export interface UserProfile {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  avatar_url?: string;
  role: UserRole;
  identifier_code?: string | null;
  department_name?: string | null;
  class_id?: string | null;
  designation?: string | null;
  school_name?: string | null;
  timezone?: string;
}

export interface PlanItem {
  id: string;
  name: string;
  description: string;
  monthly_price: number;
  annual_price: number;
  currency: string;
  student_limit: number;
  teacher_limit: number;
  admin_limit: number;
  storage_limit: number;
  live_class_limit: number;
  live_participant_limit: number;
  recording_allowance_mb: number;
  assessment_allowance: number;
  ai_quota_limit: number;
  trial_duration_days: number;
  feature_configuration: Record<string, boolean>;
  status: string;
}

export interface CourseItem {
  id: string;
  title: string;
  code: string;
  description: string;
  syllabus: string;
  thumbnail_url?: string;
  teacher_name?: string;
  teacher_email?: string;
  class_name?: string;
  progress_percent?: number;
  lesson_count?: number;
  material_count?: number;
  student_count?: number;
  last_lesson_id?: string | null;
  status: string;
}

export interface LiveClassItem {
  id: string;
  course_id: string;
  course_title: string;
  course_code?: string;
  teacher_id: string;
  teacher_name: string;
  school_name?: string;
  title: string;
  description: string;
  scheduled_start: string;
  scheduled_end: string;
  status: 'scheduled' | 'live' | 'paused' | 'ended' | 'cancelled';
  recording_enabled: number;
  is_recording: number;
  is_locked: number;
  chat_enabled: number;
  timezone: string;
  chat_room_id?: string | null;
  participant_count?: number;
  active_participants?: number;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  link_section?: string;
  is_read: number;
  created_at: string;
}
