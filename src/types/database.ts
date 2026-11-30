// Generated from the AquaVoice migrations with npm run db:types.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activities: {
        Row: {
          id: string;
          farm_id: string;
          pond_id: string | null;
          crop_cycle_id: string | null;
          created_by: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"];
          occurred_at: string;
          notes: string;
          source: Database["public"]["Enums"]["aq_activity_source"];
          idempotency_key: string;
          created_at: string;
          updated_at: string;
          activity_version: number;
          time_specified: boolean;
        };
        Insert: {
          id?: string;
          farm_id: string;
          pond_id?: string | null;
          crop_cycle_id?: string | null;
          created_by: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"];
          occurred_at: string;
          notes?: string;
          source: Database["public"]["Enums"]["aq_activity_source"];
          idempotency_key: string;
          created_at?: string;
          updated_at?: string;
          activity_version?: number;
          time_specified?: boolean;
        };
        Update: {
          id?: string;
          farm_id?: string;
          pond_id?: string | null;
          crop_cycle_id?: string | null;
          created_by?: string;
          activity_type?: Database["public"]["Enums"]["aq_activity_type"];
          occurred_at?: string;
          notes?: string;
          source?: Database["public"]["Enums"]["aq_activity_source"];
          idempotency_key?: string;
          created_at?: string;
          updated_at?: string;
          activity_version?: number;
          time_specified?: boolean;
        };
        Relationships: [
          { foreignKeyName: "activities_farm_id_created_by_fkey"; columns: ["farm_id","created_by"]; isOneToOne: false; referencedRelation: "farms"; referencedColumns: ["id","owner_id"] },
          { foreignKeyName: "activities_farm_id_fkey"; columns: ["farm_id"]; isOneToOne: false; referencedRelation: "farms"; referencedColumns: ["id"] },
          { foreignKeyName: "activities_farm_id_pond_id_fkey"; columns: ["farm_id","pond_id"]; isOneToOne: false; referencedRelation: "ponds"; referencedColumns: ["farm_id","id"] },
          { foreignKeyName: "activities_pond_id_crop_cycle_id_fkey"; columns: ["pond_id","crop_cycle_id"]; isOneToOne: false; referencedRelation: "crop_cycles"; referencedColumns: ["pond_id","id"] },
        ];
      };
      crop_cycles: {
        Row: {
          id: string;
          pond_id: string;
          species: string | null;
          stocking_date: string | null;
          initial_stock_count: number | null;
          status: Database["public"]["Enums"]["aq_crop_status"];
          harvest_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pond_id: string;
          species?: string | null;
          stocking_date?: string | null;
          initial_stock_count?: number | null;
          status?: Database["public"]["Enums"]["aq_crop_status"];
          harvest_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pond_id?: string;
          species?: string | null;
          stocking_date?: string | null;
          initial_stock_count?: number | null;
          status?: Database["public"]["Enums"]["aq_crop_status"];
          harvest_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: "crop_cycles_pond_id_fkey"; columns: ["pond_id"]; isOneToOne: false; referencedRelation: "ponds"; referencedColumns: ["id"] },
        ];
      };
      expenses: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          amount_inr: number;
          category: string;
          description: string;
        };
        Insert: {
          activity_id: string;
          amount_inr: number;
          category: string;
          description?: string;
        };
        Update: {
          activity_id?: string;
          amount_inr?: number;
          category?: string;
          description?: string;
        };
        Relationships: [
          { foreignKeyName: "expenses_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
      farms: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          village: string;
          district: string | null;
          state: string | null;
          timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          village?: string;
          district?: string | null;
          state?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          village?: string;
          district?: string | null;
          state?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: "farms_owner_id_fkey"; columns: ["owner_id"]; isOneToOne: true; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ];
      };
      feed_entries: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          quantity_kg: number;
          feed_type: string | null;
          feeding_time: string | null;
        };
        Insert: {
          activity_id: string;
          quantity_kg: number;
          feed_type?: string | null;
          feeding_time?: string | null;
        };
        Update: {
          activity_id?: string;
          quantity_kg?: number;
          feed_type?: string | null;
          feeding_time?: string | null;
        };
        Relationships: [
          { foreignKeyName: "feed_entries_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
      medicine_entries: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          product_name: string;
          quantity: number;
          unit: string;
          purpose: string | null;
        };
        Insert: {
          activity_id: string;
          product_name: string;
          quantity: number;
          unit: string;
          purpose?: string | null;
        };
        Update: {
          activity_id?: string;
          product_name?: string;
          quantity?: number;
          unit?: string;
          purpose?: string | null;
        };
        Relationships: [
          { foreignKeyName: "medicine_entries_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
      mortality_entries: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          count: number;
          suspected_reason: string | null;
        };
        Insert: {
          activity_id: string;
          count: number;
          suspected_reason?: string | null;
        };
        Update: {
          activity_id?: string;
          count?: number;
          suspected_reason?: string | null;
        };
        Relationships: [
          { foreignKeyName: "mortality_entries_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
      onboarding_drafts: {
        Row: {
          user_id: string;
          payload: Json;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          payload: Json;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          payload?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      ponds: {
        Row: {
          id: string;
          farm_id: string;
          name: string;
          area_acres: number | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          farm_id: string;
          name: string;
          area_acres?: number | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          farm_id?: string;
          name?: string;
          area_acres?: number | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          { foreignKeyName: "ponds_farm_id_fkey"; columns: ["farm_id"]; isOneToOne: false; referencedRelation: "farms"; referencedColumns: ["id"] },
        ];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          phone: string | null;
          preferred_language: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          phone?: string | null;
          preferred_language?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          phone?: string | null;
          preferred_language?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sales_entries: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          quantity_kg: number;
          amount_inr: number;
          buyer_name: string | null;
        };
        Insert: {
          activity_id: string;
          quantity_kg: number;
          amount_inr: number;
          buyer_name?: string | null;
        };
        Update: {
          activity_id?: string;
          quantity_kg?: number;
          amount_inr?: number;
          buyer_name?: string | null;
        };
        Relationships: [
          { foreignKeyName: "sales_entries_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
      voice_commands: {
        Row: {
          id: string;
          farm_id: string;
          user_id: string;
          transcript: string | null;
          detected_language: string | null;
          parsed_intent: Json | null;
          status: string;
          activity_id: string | null;
          error_code: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          farm_id: string;
          user_id: string;
          transcript?: string | null;
          detected_language?: string | null;
          parsed_intent?: Json | null;
          status: string;
          activity_id?: string | null;
          error_code?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          farm_id?: string;
          user_id?: string;
          transcript?: string | null;
          detected_language?: string | null;
          parsed_intent?: Json | null;
          status?: string;
          activity_id?: string | null;
          error_code?: string | null;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "voice_commands_farm_id_activity_id_fkey"; columns: ["farm_id","activity_id"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["farm_id","id"] },
          { foreignKeyName: "voice_commands_farm_id_fkey"; columns: ["farm_id"]; isOneToOne: false; referencedRelation: "farms"; referencedColumns: ["id"] },
          { foreignKeyName: "voice_commands_farm_id_user_id_fkey"; columns: ["farm_id","user_id"]; isOneToOne: false; referencedRelation: "farms"; referencedColumns: ["id","owner_id"] },
        ];
      };
      water_readings: {
        Row: {
          activity_id: string;
          activity_type: Database["public"]["Enums"]["aq_activity_type"] | null;
          ph: number | null;
          dissolved_oxygen_mg_l: number | null;
          temperature_c: number | null;
          salinity_ppt: number | null;
          ammonia_mg_l: number | null;
        };
        Insert: {
          activity_id: string;
          ph?: number | null;
          dissolved_oxygen_mg_l?: number | null;
          temperature_c?: number | null;
          salinity_ppt?: number | null;
          ammonia_mg_l?: number | null;
        };
        Update: {
          activity_id?: string;
          ph?: number | null;
          dissolved_oxygen_mg_l?: number | null;
          temperature_c?: number | null;
          salinity_ppt?: number | null;
          ammonia_mg_l?: number | null;
        };
        Relationships: [
          { foreignKeyName: "water_readings_activity_id_activity_type_fkey"; columns: ["activity_id","activity_type"]; isOneToOne: false; referencedRelation: "activities"; referencedColumns: ["id","activity_type"] },
        ];
      };
    };
    Views: {
      aq_activity_records: {
        Row: {
          id: string | null;
          farm_id: string | null;
          occurred_at: string | null;
          created_at: string | null;
          payload: Json | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      aq_begin_command: { Args: { p_farm: string; p_conversation: string; p_request: string; p_revision: number }; Returns: Json };
      aq_claim_transcription: { Args: { p_request_id: string }; Returns: Json };
      aq_delete_activity: { Args: { p_id: string }; Returns: boolean };
      aq_end_command: { Args: { p_farm: string; p_conversation: string; p_request: string; p_revision: number; p_ttl: number; p_snapshot?: string }; Returns: boolean };
      aq_onboard: { Args: { p: Json; p_language: string }; Returns: string };
      aq_save_crop: { Args: { p_pond: string; p: Json }; Returns: string };
      aq_save_draft: { Args: { p: Json }; Returns: boolean };
      aq_save_pond: { Args: { p: Json }; Returns: string };
      aq_save_profile: { Args: { p: Json }; Returns: boolean };
      aq_voice_execution: { Args: { p_conversation: string; p_command: string; p_revision: number; p_request: string; p_operation: string }; Returns: Json };
      aq_workspace: { Args: Record<PropertyKey, never>; Returns: Json };
      aq_write_activity: { Args: { p: Json; p_mode: string; p_source: string; p_key: string }; Returns: string };
    };
    Enums: {
      aq_activity_source: "manual" | "voice";
      aq_activity_type: "feed" | "water_quality" | "expense" | "mortality" | "medicine" | "sale" | "note";
      aq_crop_status: "planned" | "active" | "harvested" | "closed";
    };
    CompositeTypes: Record<never, never>;
  };
};
