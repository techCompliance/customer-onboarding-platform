/**
 * Supabase Database Types
 * Generate with: npx supabase gen types typescript --local > types/supabase.ts
 * Or connect to cloud project and run: npx supabase gen types typescript --project-id [ref] > types/supabase.ts
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          primary_color: string;
          logo_url: string | null;
          plan: string;
          seats: number;
          settings: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          primary_color?: string;
          logo_url?: string | null;
          plan?: string;
          seats?: number;
          settings?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          primary_color?: string;
          logo_url?: string | null;
          plan?: string;
          seats?: number;
          settings?: Json;
          created_at?: string;
          updated_at?: string;
        };
      };
      users: {
        Row: {
          id: string;
          organization_id: string;
          email: string;
          name: string | null;
          role: string;
          auth_user_id: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          email: string;
          name?: string | null;
          role?: string;
          auth_user_id?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          email?: string;
          name?: string | null;
          role?: string;
          auth_user_id?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      customers: {
        Row: {
          id: string;
          organization_id: string;
          assigned_to_id: string | null;
          first_name: string | null;
          last_name: string | null;
          email: string | null;
          phone: string | null;
          date_of_birth: string | null;
          civil_status: string | null;
          dependents: number;
          address_street: string | null;
          address_city: string | null;
          address_postal: string | null;
          address_country: string;
          employer: string | null;
          occupation: string | null;
          employment_type: string | null;
          employment_start_date: string | null;
          status: string;
          onboarding_step: number;
          invite_token: string | null;
          invite_expires_at: string | null;
          consents: Json;
          data_retention_until: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          assigned_to_id?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          email?: string | null;
          phone?: string | null;
          date_of_birth?: string | null;
          civil_status?: string | null;
          dependents?: number;
          address_street?: string | null;
          address_city?: string | null;
          address_postal?: string | null;
          address_country?: string;
          employer?: string | null;
          occupation?: string | null;
          employment_type?: string | null;
          employment_start_date?: string | null;
          status?: string;
          onboarding_step?: number;
          invite_token?: string | null;
          invite_expires_at?: string | null;
          consents?: Json;
          data_retention_until?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          assigned_to_id?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          email?: string | null;
          phone?: string | null;
          date_of_birth?: string | null;
          civil_status?: string | null;
          dependents?: number;
          address_street?: string | null;
          address_city?: string | null;
          address_postal?: string | null;
          address_country?: string;
          employer?: string | null;
          occupation?: string | null;
          employment_type?: string | null;
          employment_start_date?: string | null;
          status?: string;
          onboarding_step?: number;
          invite_token?: string | null;
          invite_expires_at?: string | null;
          consents?: Json;
          data_retention_until?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      customer_finances: {
        Row: {
          id: string;
          customer_id: string;
          annual_income: number | null;
          other_income: number | null;
          monthly_rent: number | null;
          monthly_utilities: number | null;
          monthly_food: number | null;
          monthly_transport: number | null;
          monthly_other: number | null;
          total_debt: number | null;
          monthly_debt_payments: number | null;
          debt_to_income_ratio: string | null;
          disposable_income: number | null;
          credit_score: number | null;
          credit_check_date: string | null;
          credit_check_provider: string | null;
          credit_check_result: Json | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          annual_income?: number | null;
          other_income?: number | null;
          monthly_rent?: number | null;
          monthly_utilities?: number | null;
          monthly_food?: number | null;
          monthly_transport?: number | null;
          monthly_other?: number | null;
          total_debt?: number | null;
          monthly_debt_payments?: number | null;
          debt_to_income_ratio?: string | null;
          disposable_income?: number | null;
          credit_score?: number | null;
          credit_check_date?: string | null;
          credit_check_provider?: string | null;
          credit_check_result?: Json | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          annual_income?: number | null;
          other_income?: number | null;
          monthly_rent?: number | null;
          monthly_utilities?: number | null;
          monthly_food?: number | null;
          monthly_transport?: number | null;
          monthly_other?: number | null;
          total_debt?: number | null;
          monthly_debt_payments?: number | null;
          debt_to_income_ratio?: string | null;
          disposable_income?: number | null;
          credit_score?: number | null;
          credit_check_date?: string | null;
          credit_check_provider?: string | null;
          credit_check_result?: Json | null;
          updated_at?: string;
        };
      };
      // Additional table types will be generated when connected to Supabase
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
  };
}
