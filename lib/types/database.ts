// NOTE: these are hand-written to match supabase/migrations/0001_init.sql
// exactly. Once the Supabase project is actually created and the migration
// is applied for real, replace this whole file with the output of:
//   supabase gen types typescript --project-id <id> > lib/types/database.ts
// so the types can never silently drift from the live schema again.

export type UserRole = "hod" | "faculty" | "admin";
export type Designation = "professor" | "associate_professor" | "assistant_professor";
export type CourseType = "theory" | "lab";
export type SlotType = "regular" | "lab" | "break";
export type PlanStatus = "draft" | "proposed" | "published" | "rejected";
export type ResponsibilityType = "teaching" | "lab" | "mentoring" | "admin" | "coordination";
export type RequestType = "leave" | "workload_review" | "duty_swap" | "schedule_conflict";
export type RequestStatus = "pending" | "analyzed" | "simulated" | "approved" | "rejected";
export type SimulationStatus = "pending" | "valid" | "exception_required" | "rejected";
export type NotificationChannel = "in_app" | "email" | "whatsapp";
export type NotificationStatus = "pending" | "sent" | "failed";
export type AiRoleContext = "faculty_copilot" | "hod_assistant" | "communication_generator";
export type ExportType =
  | "pdf_lesson_plan"
  | "pdf_quiz"
  | "pdf_assignment"
  | "pdf_circulation_timetable"
  | "pptx_slides";

export interface Database {
  public: {
    Tables: {
      departments: {
        Row: {
          id: string;
          name: string;
          hod_id: string | null;
          access_code: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          hod_id?: string | null;
          access_code: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["departments"]["Insert"]>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          role: UserRole;
          designation: Designation | null;
          department_id: string | null;
          phone: string | null;
          is_coordinator: boolean;
          coordinator_section_id: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name: string;
          role?: UserRole;
          designation?: Designation | null;
          department_id?: string | null;
          phone?: string | null;
          is_coordinator?: boolean;
          coordinator_section_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      sections: {
        Row: {
          id: string;
          name: string;
          department_id: string;
          branch: string;
          year: number;
          semester: number;
          academic_year: string;
          coordinator_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          department_id: string;
          branch: string;
          year?: number;
          semester: number;
          academic_year: string;
          coordinator_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sections"]["Insert"]>;
        Relationships: [];
      };
      requests: {
        Row: {
          id: string;
          requester_id: string;
          type: RequestType;
          subject: string;
          body: string;
          status: RequestStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          requester_id: string;
          type: RequestType;
          subject: string;
          body: string;
          status?: RequestStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["requests"]["Insert"]>;
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          code: string;
          name: string;
          type: CourseType;
          required_hours: number;
          department_id: string;
          qualification_notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          type?: CourseType;
          required_hours: number;
          department_id: string;
          qualification_notes?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["courses"]["Insert"]>;
        Relationships: [];
      };
      faculty_courses: {
        Row: {
          id: string;
          faculty_id: string;
          course_id: string;
          section_id: string | null;
          is_qualified: boolean;
          is_active_assignment: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          faculty_id: string;
          course_id: string;
          section_id?: string | null;
          is_qualified?: boolean;
          is_active_assignment?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["faculty_courses"]["Insert"]>;
        Relationships: [];
      };
      time_slots: {
        Row: {
          id: string;
          department_id: string;
          day_of_week: number;
          start_time: string;
          end_time: string;
          slot_type: SlotType;
          created_at: string;
        };
        Insert: {
          id?: string;
          department_id: string;
          day_of_week: number;
          start_time: string;
          end_time: string;
          slot_type?: SlotType;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["time_slots"]["Insert"]>;
        Relationships: [];
      };
      rooms: {
        Row: {
          id: string;
          name: string;
          type: string;
          capacity: number | null;
          department_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          type: string;
          capacity?: number | null;
          department_id: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["rooms"]["Insert"]>;
        Relationships: [];
      };
      plan_versions: {
        Row: {
          id: string;
          department_id: string;
          version_number: number;
          status: PlanStatus;
          based_on_version_id: string | null;
          effective_from: string | null;
          approved_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          department_id: string;
          version_number: number;
          status?: PlanStatus;
          based_on_version_id?: string | null;
          effective_from?: string | null;
          approved_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["plan_versions"]["Insert"]>;
        Relationships: [];
      };
      timetable_entries: {
        Row: {
          id: string;
          plan_version_id: string;
          section_id: string;
          course_id: string;
          faculty_id: string;
          time_slot_id: string;
          room_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          plan_version_id: string;
          section_id: string;
          course_id: string;
          faculty_id: string;
          time_slot_id: string;
          room_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["timetable_entries"]["Insert"]>;
        Relationships: [];
      };
      workload_limits: {
        Row: { designation: Designation; weekly_hours: number };
        Insert: { designation: Designation; weekly_hours: number };
        Update: Partial<Database["public"]["Tables"]["workload_limits"]["Insert"]>;
        Relationships: [];
      };
      workload_entries: {
        Row: {
          id: string;
          faculty_id: string;
          plan_version_id: string;
          responsibility_type: ResponsibilityType;
          reference_id: string | null;
          weekly_hours: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          faculty_id: string;
          plan_version_id: string;
          responsibility_type: ResponsibilityType;
          reference_id?: string | null;
          weekly_hours: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["workload_entries"]["Insert"]>;
        Relationships: [];
      };
      leave_requests: {
        Row: {
          request_id: string;
          start_date: string;
          end_date: string;
          mandatory: boolean;
          reason: string;
        };
        Insert: {
          request_id: string;
          start_date: string;
          end_date: string;
          mandatory?: boolean;
          reason: string;
        };
        Update: Partial<Database["public"]["Tables"]["leave_requests"]["Insert"]>;
        Relationships: [];
      };
      simulations: {
        Row: {
          id: string;
          request_id: string | null;
          base_version_id: string;
          proposed_version_id: string | null;
          status: SimulationStatus;
          conflicts: unknown;
          extra_hours_summary: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          request_id?: string | null;
          base_version_id: string;
          proposed_version_id?: string | null;
          status?: SimulationStatus;
          conflicts?: unknown;
          extra_hours_summary?: unknown;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["simulations"]["Insert"]>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          event_type: string;
          channel: NotificationChannel;
          status: NotificationStatus;
          payload: unknown;
          created_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          event_type: string;
          channel: NotificationChannel;
          status?: NotificationStatus;
          payload?: unknown;
          created_at?: string;
          read_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["notifications"]["Insert"]>;
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          before: unknown;
          after: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          before?: unknown;
          after?: unknown;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["audit_logs"]["Insert"]>;
        Relationships: [];
      };
      ai_conversations: {
        Row: {
          id: string;
          user_id: string;
          role_context: AiRoleContext;
          messages: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          role_context: AiRoleContext;
          messages?: unknown;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_conversations"]["Insert"]>;
        Relationships: [];
      };
      exports: {
        Row: {
          id: string;
          user_id: string;
          export_type: ExportType;
          storage_path: string;
          request_context: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          export_type: ExportType;
          storage_path: string;
          request_context?: unknown;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["exports"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      decide_simulation: {
        Args: { p_simulation_id: string; p_decision: string };
        Returns: string;
      };
    };
    Enums: {
      user_role: UserRole;
      designation: Designation;
      course_type: CourseType;
      slot_type: SlotType;
      plan_status: PlanStatus;
      responsibility_type: ResponsibilityType;
      request_type: RequestType;
      request_status: RequestStatus;
      simulation_status: SimulationStatus;
      notification_channel: NotificationChannel;
      notification_status: NotificationStatus;
      ai_role_context: AiRoleContext;
      export_type: ExportType;
    };
    CompositeTypes: Record<string, never>;
  };
}
