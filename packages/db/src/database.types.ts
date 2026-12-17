export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      ai_conversations: {
        Row: {
          created_at: string;
          id: string;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_conversations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_messages: {
        Row: {
          citations: NonNullable<Json>;
          content: string;
          conversation_id: string;
          created_at: string;
          id: string;
          input_tokens: number | null;
          model: string | null;
          output_tokens: number | null;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          citations?: NonNullable<Json>;
          content: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          input_tokens?: number | null;
          model?: string | null;
          output_tokens?: number | null;
          role: string;
        };
        Update: {
          citations?: NonNullable<Json>;
          content?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          input_tokens?: number | null;
          model?: string | null;
          output_tokens?: number | null;
          role?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "ai_conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          metadata: NonNullable<Json>;
          target_id: string | null;
          target_type: string | null;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          metadata?: NonNullable<Json>;
          target_id?: string | null;
          target_type?: string | null;
          workspace_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          metadata?: NonNullable<Json>;
          target_id?: string | null;
          target_type?: string | null;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_customers: {
        Row: {
          created_at: string;
          stripe_customer_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          stripe_customer_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          stripe_customer_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "billing_customers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      comment_reactions: {
        Row: {
          comment_id: string;
          created_at: string;
          emoji: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment_id: string;
          created_at?: string;
          emoji: string;
          user_id: string;
        };
        Update: {
          comment_id?: string;
          created_at?: string;
          emoji?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comment_reactions_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
        ];
      };
      comment_threads: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          page_id: string;
          resolved_at: string | null;
          resolved_by: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          page_id: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          page_id?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comment_threads_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comment_threads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          author_id: string | null;
          body: NonNullable<Json>;
          created_at: string;
          deleted_at: string | null;
          id: string;
          page_id: string;
          thread_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          page_id: string;
          thread_id: string;
          updated_at?: string;
        };
        Update: {
          author_id?: string | null;
          body?: NonNullable<Json>;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          page_id?: string;
          thread_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "comment_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      content_reports: {
        Row: {
          created_at: string;
          details: string | null;
          excerpt: string | null;
          id: string;
          kind: string;
          page_id: string | null;
          reason: string;
          reporter_id: string | null;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string | null;
          excerpt?: string | null;
          id?: string;
          kind: string;
          page_id?: string | null;
          reason: string;
          reporter_id?: string | null;
          workspace_id?: string | null;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          excerpt?: string | null;
          id?: string;
          kind?: string;
          page_id?: string | null;
          reason?: string;
          reporter_id?: string | null;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "content_reports_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "content_reports_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      data_requests: {
        Row: {
          completed_at: string | null;
          created_at: string;
          file_path: string | null;
          id: string;
          scheduled_for: string | null;
          status: Database["public"]["Enums"]["data_request_status"];
          type: Database["public"]["Enums"]["data_request_type"];
          user_id: string;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          file_path?: string | null;
          id?: string;
          scheduled_for?: string | null;
          status?: Database["public"]["Enums"]["data_request_status"];
          type: Database["public"]["Enums"]["data_request_type"];
          user_id: string;
          workspace_id?: string | null;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          file_path?: string | null;
          id?: string;
          scheduled_for?: string | null;
          status?: Database["public"]["Enums"]["data_request_status"];
          type?: Database["public"]["Enums"]["data_request_type"];
          user_id?: string;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "data_requests_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      database_properties: {
        Row: {
          config: NonNullable<Json>;
          created_at: string;
          database_id: string;
          id: string;
          name: string;
          position: string;
          type: Database["public"]["Enums"]["property_type"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          config?: NonNullable<Json>;
          created_at?: string;
          database_id: string;
          id?: string;
          name: string;
          position: string;
          type: Database["public"]["Enums"]["property_type"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          config?: NonNullable<Json>;
          created_at?: string;
          database_id?: string;
          id?: string;
          name?: string;
          position?: string;
          type?: Database["public"]["Enums"]["property_type"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "database_properties_database_id_fkey";
            columns: ["database_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "database_properties_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      database_views: {
        Row: {
          config: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          database_id: string;
          id: string;
          name: string;
          position: string;
          type: Database["public"]["Enums"]["view_type"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          config?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          database_id: string;
          id?: string;
          name: string;
          position: string;
          type?: Database["public"]["Enums"]["view_type"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          config?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          database_id?: string;
          id?: string;
          name?: string;
          position?: string;
          type?: Database["public"]["Enums"]["view_type"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "database_views_database_id_fkey";
            columns: ["database_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "database_views_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      files: {
        Row: {
          created_at: string;
          id: string;
          mime_type: string;
          object_path: string;
          page_id: string | null;
          size_bytes: number;
          uploaded_at: string | null;
          uploaded_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          mime_type: string;
          object_path: string;
          page_id?: string | null;
          size_bytes: number;
          uploaded_at?: string | null;
          uploaded_by?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          mime_type?: string;
          object_path?: string;
          page_id?: string | null;
          size_bytes?: number;
          uploaded_at?: string | null;
          uploaded_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "files_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      legal_acceptances: {
        Row: {
          accepted_at: string;
          document: string;
          id: number;
          user_id: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string;
          document: string;
          id?: never;
          user_id: string;
          version: string;
        };
        Update: {
          accepted_at?: string;
          document?: string;
          id?: never;
          user_id?: string;
          version?: string;
        };
        Relationships: [];
      };
      page_chunks: {
        Row: {
          chunk_index: number;
          content: string;
          content_hash: string;
          created_at: string;
          embedding: string;
          embedding_model: string;
          id: number;
          page_id: string;
          token_count: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          chunk_index: number;
          content: string;
          content_hash: string;
          created_at?: string;
          embedding: string;
          embedding_model: string;
          id?: never;
          page_id: string;
          token_count?: number | null;
          workspace_id: string;
        };
        Update: {
          chunk_index?: number;
          content?: string;
          content_hash?: string;
          created_at?: string;
          embedding?: string;
          embedding_model?: string;
          id?: never;
          page_id?: string;
          token_count?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "page_chunks_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_chunks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      page_contents: {
        Row: {
          blocks: NonNullable<Json>;
          content_hash: string | null;
          page_id: string;
          plain_text: string;
          search: unknown;
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
          ydoc: string | null;
        };
        ComputedFields: never;
        Insert: {
          blocks?: NonNullable<Json>;
          content_hash?: string | null;
          page_id: string;
          plain_text?: string;
          search?: unknown;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
          ydoc?: string | null;
        };
        Update: {
          blocks?: NonNullable<Json>;
          content_hash?: string | null;
          page_id?: string;
          plain_text?: string;
          search?: unknown;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
          ydoc?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "page_contents_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: true;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_contents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      page_members: {
        Row: {
          access: Database["public"]["Enums"]["page_access"];
          created_at: string;
          granted_by: string | null;
          page_id: string;
          share_link_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          access: Database["public"]["Enums"]["page_access"];
          created_at?: string;
          granted_by?: string | null;
          page_id: string;
          share_link_id?: string | null;
          user_id: string;
        };
        Update: {
          access?: Database["public"]["Enums"]["page_access"];
          created_at?: string;
          granted_by?: string | null;
          page_id?: string;
          share_link_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "page_members_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_members_share_link_id_fkey";
            columns: ["share_link_id"];
            isOneToOne: false;
            referencedRelation: "share_links";
            referencedColumns: ["id"];
          },
        ];
      };
      page_relations: {
        Row: {
          created_at: string;
          from_page_id: string;
          property_id: string;
          to_page_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          from_page_id: string;
          property_id: string;
          to_page_id: string;
        };
        Update: {
          created_at?: string;
          from_page_id?: string;
          property_id?: string;
          to_page_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "page_relations_from_page_id_fkey";
            columns: ["from_page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_relations_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "database_properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_relations_to_page_id_fkey";
            columns: ["to_page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
        ];
      };
      pages: {
        Row: {
          archived_at: string | null;
          archived_by: string | null;
          cover_url: string | null;
          created_at: string;
          created_by: string | null;
          database_id: string | null;
          icon: string | null;
          id: string;
          is_inline: boolean;
          kind: Database["public"]["Enums"]["page_kind"];
          last_edited_by: string | null;
          parent_id: string | null;
          path: string[];
          position: string;
          private_owner_id: string | null;
          properties: NonNullable<Json>;
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          archived_by?: string | null;
          cover_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          database_id?: string | null;
          icon?: string | null;
          id?: string;
          is_inline?: boolean;
          kind?: Database["public"]["Enums"]["page_kind"];
          last_edited_by?: string | null;
          parent_id?: string | null;
          path?: string[];
          position: string;
          private_owner_id?: string | null;
          properties?: NonNullable<Json>;
          title?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          archived_by?: string | null;
          cover_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          database_id?: string | null;
          icon?: string | null;
          id?: string;
          is_inline?: boolean;
          kind?: Database["public"]["Enums"]["page_kind"];
          last_edited_by?: string | null;
          parent_id?: string | null;
          path?: string[];
          position?: string;
          private_owner_id?: string | null;
          properties?: NonNullable<Json>;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pages_database_id_fkey";
            columns: ["database_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pages_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      plan_limits: {
        Row: {
          ai_credits_per_month: number;
          max_file_bytes: number;
          max_guests: number | null;
          max_members: number | null;
          max_pages: number | null;
          plan: Database["public"]["Enums"]["plan_tier"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ai_credits_per_month: number;
          max_file_bytes: number;
          max_guests?: number | null;
          max_members?: number | null;
          max_pages?: number | null;
          plan: Database["public"]["Enums"]["plan_tier"];
          updated_at?: string;
        };
        Update: {
          ai_credits_per_month?: number;
          max_file_bytes?: number;
          max_guests?: number | null;
          max_members?: number | null;
          max_pages?: number | null;
          plan?: Database["public"]["Enums"]["plan_tier"];
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          display_name: string | null;
          email: string;
          id: string;
          locale: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          display_name?: string | null;
          email: string;
          id: string;
          locale?: string;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string;
          id?: string;
          locale?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      share_links: {
        Row: {
          access: Database["public"]["Enums"]["page_access"];
          allow_anonymous: boolean;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          page_id: string;
          token: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          access?: Database["public"]["Enums"]["page_access"];
          allow_anonymous?: boolean;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          page_id: string;
          token?: string;
          workspace_id: string;
        };
        Update: {
          access?: Database["public"]["Enums"]["page_access"];
          allow_anonymous?: boolean;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          page_id?: string;
          token?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "share_links_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "share_links_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean;
          canceled_at: string | null;
          created_at: string;
          current_period_end: string | null;
          id: string;
          price_id: string;
          quantity: number;
          status: Database["public"]["Enums"]["subscription_status"];
          stripe_customer_id: string;
          stripe_updated_at: string | null;
          trial_end: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_at_period_end?: boolean;
          canceled_at?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          id: string;
          price_id: string;
          quantity?: number;
          status: Database["public"]["Enums"]["subscription_status"];
          stripe_customer_id: string;
          stripe_updated_at?: string | null;
          trial_end?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          cancel_at_period_end?: boolean;
          canceled_at?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          id?: string;
          price_id?: string;
          quantity?: number;
          status?: Database["public"]["Enums"]["subscription_status"];
          stripe_customer_id?: string;
          stripe_updated_at?: string | null;
          trial_end?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      usage_counters: {
        Row: {
          metric: string;
          period_start: string;
          value: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          metric: string;
          period_start: string;
          value?: number;
          workspace_id: string;
        };
        Update: {
          metric?: string;
          period_start?: string;
          value?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_counters_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      usage_events: {
        Row: {
          cache_read_tokens: number;
          created_at: string;
          credits: number;
          feature: Database["public"]["Enums"]["ai_feature"];
          id: number;
          input_tokens: number;
          model: string;
          output_tokens: number;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          cache_read_tokens?: number;
          created_at?: string;
          credits: number;
          feature: Database["public"]["Enums"]["ai_feature"];
          id?: never;
          input_tokens?: number;
          model: string;
          output_tokens?: number;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          cache_read_tokens?: number;
          created_at?: string;
          credits?: number;
          feature?: Database["public"]["Enums"]["ai_feature"];
          id?: never;
          input_tokens?: number;
          model?: string;
          output_tokens?: number;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          role: Database["public"]["Enums"]["workspace_role"];
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          role?: Database["public"]["Enums"]["workspace_role"];
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          role?: Database["public"]["Enums"]["workspace_role"];
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          created_at: string;
          role: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role?: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database["public"]["Enums"]["workspace_role"];
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          created_by: string | null;
          icon: string | null;
          id: string;
          name: string;
          plan: Database["public"]["Enums"]["plan_tier"];
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          name: string;
          plan?: Database["public"]["Enums"]["plan_tier"];
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          icon?: string | null;
          id?: string;
          name?: string;
          plan?: Database["public"]["Enums"]["plan_tier"];
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      ai_claim_index_batch: {
        Args: { p_limit: number; p_workspace_id?: string };
        Returns: {
          content_hash: string;
          page_id: string;
          plain_text: string;
          title: string;
          workspace_id: string;
        }[];
      };
      ai_release_index: { Args: { p_page_id: string }; Returns: undefined };
      ai_reserve_credits: { Args: { p_credits: number; p_workspace_id: string }; Returns: number };
      ai_settle_credits: {
        Args: {
          p_cache_read_tokens: number;
          p_credits: number;
          p_feature: Database["public"]["Enums"]["ai_feature"];
          p_input_tokens: number;
          p_model: string;
          p_output_tokens: number;
          p_reserved: number;
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      ai_store_page_chunks: {
        Args: {
          p_chunks: Json;
          p_content_hash: string;
          p_model: string;
          p_page_id: string;
          p_tokens: number;
        };
        Returns: boolean;
      };
      billing_claim_event: { Args: { p_event_id: string; p_type: string }; Returns: string };
      billing_finish_event: { Args: { p_error?: string; p_event_id: string }; Returns: undefined };
      billing_link_customer: {
        Args: { p_customer_id: string; p_workspace_id: string };
        Returns: boolean;
      };
      billing_sync_subscription: {
        Args: {
          p_cancel_at_period_end: boolean;
          p_canceled_at: string;
          p_current_period_end: string;
          p_customer_id: string;
          p_event_at: string;
          p_price_id: string;
          p_quantity: number;
          p_status: Database["public"]["Enums"]["subscription_status"];
          p_subscription_id: string;
          p_trial_end: string;
          p_workspace_id: string;
        };
        Returns: boolean;
      };
      change_property_type: {
        Args: { p_property_id: string; p_type: Database["public"]["Enums"]["property_type"] };
        Returns: undefined;
      };
      cleanup_orphan_files: {
        Args: { p_limit?: number };
        Returns: {
          object_path: string;
        }[];
      };
      collab_load_document: { Args: { p_page_id: string }; Returns: Json };
      collab_page_access: {
        Args: { p_page_id: string; p_user_id: string };
        Returns: Database["public"]["Enums"]["page_access"];
      };
      collab_store_document: {
        Args: {
          p_blocks: Json;
          p_page_id: string;
          p_plain_text: string;
          p_user_id: string;
          p_ydoc: string;
        };
        Returns: number;
      };
      create_comment_thread: { Args: { p_body: Json; p_page_id: string }; Returns: string };
      create_database: {
        Args: {
          p_inline?: boolean;
          p_parent_id: string;
          p_position: string;
          p_private: boolean;
          p_title: string;
          p_title_property: string;
          p_view_name: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      create_file_upload: {
        Args: { p_file_name: string; p_mime_type: string; p_page_id: string; p_size_bytes: number };
        Returns: {
          file_id: string;
          object_path: string;
        }[];
      };
      create_invitation: {
        Args: {
          p_email: string;
          p_role?: Database["public"]["Enums"]["workspace_role"];
          p_workspace_id: string;
        };
        Returns: string;
      };
      create_workspace: { Args: { p_name: string; p_slug?: string }; Returns: string };
      delete_my_account: { Args: { p_confirmation: string }; Returns: string[] };
      delete_workspace: {
        Args: { p_confirmation: string; p_workspace_id: string };
        Returns: undefined;
      };
      get_billing_status: { Args: { p_workspace_id: string }; Returns: Json };
      get_invitation: { Args: { p_token: string }; Returns: Json };
      get_shared_file: { Args: { p_file_id: string; p_token: string }; Returns: string };
      get_shared_page: { Args: { p_page_id?: string; p_token: string }; Returns: Json };
      get_workspace_usage: { Args: { p_workspace_id: string }; Returns: Json };
      leave_workspace: { Args: { p_workspace_id: string }; Returns: undefined };
      list_page_comments: { Args: { p_page_id: string }; Returns: Json };
      list_page_shares: { Args: { p_page_id: string }; Returns: Json };
      list_shared_with_me: {
        Args: Record<PropertyKey, never>;
        Returns: {
          access: Database["public"]["Enums"]["page_access"];
          icon: string;
          id: string;
          kind: Database["public"]["Enums"]["page_kind"];
          shared_at: string;
          title: string;
          workspace_name: string;
        }[];
      };
      list_trash: {
        Args: { p_workspace_id: string };
        Returns: {
          archived_at: string;
          archived_by: string;
          database_id: string;
          icon: string;
          id: string;
          kind: Database["public"]["Enums"]["page_kind"];
          parent_id: string;
          private_owner_id: string;
          title: string;
        }[];
      };
      match_page_chunks: {
        Args: { p_match_count?: number; p_query_embedding: string; p_workspace_id: string };
        Returns: {
          chunk_index: number;
          content: string;
          icon: string;
          page_id: string;
          similarity: number;
          title: string;
        }[];
      };
      match_pages_by_text: {
        Args: { p_match_count?: number; p_query: string; p_workspace_id: string };
        Returns: {
          content: string;
          icon: string;
          page_id: string;
          similarity: number;
          title: string;
        }[];
      };
      my_page_access: {
        Args: { p_page_id: string };
        Returns: Database["public"]["Enums"]["page_access"];
      };
      query_database_rows: {
        Args: {
          p_database_id: string;
          p_date_from?: string;
          p_date_property?: string;
          p_date_to?: string;
          p_filter?: Json;
          p_limit?: number;
          p_offset?: number;
          p_search?: string;
          p_sorts?: Json;
        };
        Returns: Json;
      };
      redeem_share_link: { Args: { p_token: string }; Returns: string };
      remove_member: { Args: { p_user_id: string; p_workspace_id: string }; Returns: undefined };
      report_content: {
        Args: {
          p_details?: string;
          p_excerpt?: string;
          p_kind: string;
          p_page_id?: string;
          p_reason: string;
          p_token?: string;
          p_workspace_id?: string;
        };
        Returns: string;
      };
      restore_page: { Args: { p_page_id: string }; Returns: undefined };
      save_page_content: {
        Args: { p_base_version: number; p_blocks: Json; p_page_id: string; p_plain_text: string };
        Returns: number;
      };
      search_pages: {
        Args: { p_limit?: number; p_query: string; p_workspace_id: string };
        Returns: {
          database_id: string;
          icon: string;
          id: string;
          kind: Database["public"]["Enums"]["page_kind"];
          parent_id: string;
          private_owner_id: string;
          title: string;
          updated_at: string;
        }[];
      };
      set_member_role: {
        Args: {
          p_role: Database["public"]["Enums"]["workspace_role"];
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      set_row_property: {
        Args: { p_property_id: string; p_row_id: string; p_value: Json };
        Returns: undefined;
      };
      set_row_relations: {
        Args: { p_property_id: string; p_row_id: string; p_target_ids: string[] };
        Returns: undefined;
      };
      share_page_with_email: {
        Args: {
          p_access: Database["public"]["Enums"]["page_access"];
          p_email: string;
          p_page_id: string;
        };
        Returns: Json;
      };
      transfer_ownership: {
        Args: { p_new_owner_id: string; p_workspace_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      ai_feature: "summarize" | "rewrite" | "continue" | "chat" | "embed";
      data_request_status: "pending" | "processing" | "completed" | "failed" | "cancelled";
      data_request_type: "export" | "deletion";
      page_access: "view" | "comment" | "edit" | "full_access";
      page_kind: "page" | "database";
      plan_tier: "free" | "pro";
      property_type: "title" | "text" | "number" | "select" | "date" | "checkbox" | "relation";
      subscription_status:
        | "incomplete"
        | "incomplete_expired"
        | "trialing"
        | "active"
        | "past_due"
        | "canceled"
        | "unpaid"
        | "paused";
      view_type: "table" | "board" | "calendar";
      workspace_role: "owner" | "admin" | "member";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      ai_feature: ["summarize", "rewrite", "continue", "chat", "embed"],
      data_request_status: ["pending", "processing", "completed", "failed", "cancelled"],
      data_request_type: ["export", "deletion"],
      page_access: ["view", "comment", "edit", "full_access"],
      page_kind: ["page", "database"],
      plan_tier: ["free", "pro"],
      property_type: ["title", "text", "number", "select", "date", "checkbox", "relation"],
      subscription_status: [
        "incomplete",
        "incomplete_expired",
        "trialing",
        "active",
        "past_due",
        "canceled",
        "unpaid",
        "paused",
      ],
      view_type: ["table", "board", "calendar"],
      workspace_role: ["owner", "admin", "member"],
    },
  },
} as const;
