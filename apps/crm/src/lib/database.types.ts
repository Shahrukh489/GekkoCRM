
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activities": {
                  Row: {
                    "actor_id": string | null,"body": string | null,"created_at": string,"customer_id": string | null,"deal_id": string | null,"direction": string | null,"id": string,"lead_id": string | null,"metadata": NonNullable<Json>,"occurred_at": string,"subject": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"body"?: string | null,"created_at"?: string,"customer_id"?: string | null,"deal_id"?: string | null,"direction"?: string | null,"id"?: string,"lead_id"?: string | null,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"subject": string,"type": string
                  }
                  Update: {
                    "actor_id"?: string | null,"body"?: string | null,"created_at"?: string,"customer_id"?: string | null,"deal_id"?: string | null,"direction"?: string | null,"id"?: string,"lead_id"?: string | null,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"subject"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activities_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activities_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activities_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activities_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"app_settings": {
                  Row: {
                    "description": string,"key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string,"key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "description"?: string,"key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "assignee_id": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"customer_timezone": string | null,"deal_id": string | null,"ends_at": string,"id": string,"lead_id": string | null,"location": string | null,"notes": string | null,"starts_at": string,"status": string,"title": string | null,"type": string,"updated_at": string,"appointment_title": string | null
                  }
                  ComputedFields: "appointment_title"
                  Insert: {
                    "assignee_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"customer_timezone"?: string | null,"deal_id"?: string | null,"ends_at": string,"id"?: string,"lead_id"?: string | null,"location"?: string | null,"notes"?: string | null,"starts_at": string,"status"?: string,"title"?: string | null,"type"?: string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"customer_timezone"?: string | null,"deal_id"?: string | null,"ends_at"?: string,"id"?: string,"lead_id"?: string | null,"location"?: string | null,"notes"?: string | null,"starts_at"?: string,"status"?: string,"title"?: string | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"attribution_events": {
                  Row: {
                    "campaign": string | null,"content": string | null,"created_at": string,"fbclid": string | null,"gbraid": string | null,"gclid": string | null,"id": string,"landing_page": string | null,"lead_id": string,"medium": string | null,"meta": NonNullable<Json>,"occurred_at": string,"referrer": string | null,"source": string | null,"submission_id": string | null,"term": string | null,"touch": string,"wbraid": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign"?: string | null,"content"?: string | null,"created_at"?: string,"fbclid"?: string | null,"gbraid"?: string | null,"gclid"?: string | null,"id"?: string,"landing_page"?: string | null,"lead_id": string,"medium"?: string | null,"meta"?: NonNullable<Json>,"occurred_at"?: string,"referrer"?: string | null,"source"?: string | null,"submission_id"?: string | null,"term"?: string | null,"touch": string,"wbraid"?: string | null
                  }
                  Update: {
                    "campaign"?: string | null,"content"?: string | null,"created_at"?: string,"fbclid"?: string | null,"gbraid"?: string | null,"gclid"?: string | null,"id"?: string,"landing_page"?: string | null,"lead_id"?: string,"medium"?: string | null,"meta"?: NonNullable<Json>,"occurred_at"?: string,"referrer"?: string | null,"source"?: string | null,"submission_id"?: string | null,"term"?: string | null,"touch"?: string,"wbraid"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attribution_events_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attribution_events_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "lead_submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": string,"new_data": Json | null,"old_data": Json | null,"record_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"companies": {
                  Row: {
                    "address": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"industry": string | null,"name": string,"phone": string | null,"phone_country": string | null,"phone_e164": string | null,"phone_ext": string | null,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"industry"?: string | null,"name": string,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"industry"?: string | null,"name"?: string,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "companies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"consent_records": {
                  Row: {
                    "consent_type": string,"contact_id": string | null,"created_by": string | null,"granted": boolean,"id": string,"ip_hash": string | null,"lead_id": string | null,"recorded_at": string,"source": string,"text_shown": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "consent_type": string,"contact_id"?: string | null,"created_by"?: string | null,"granted": boolean,"id"?: string,"ip_hash"?: string | null,"lead_id"?: string | null,"recorded_at"?: string,"source"?: string,"text_shown"?: string | null
                  }
                  Update: {
                    "consent_type"?: string,"contact_id"?: string | null,"created_by"?: string | null,"granted"?: boolean,"id"?: string,"ip_hash"?: string | null,"lead_id"?: string | null,"recorded_at"?: string,"source"?: string,"text_shown"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_records_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_records_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_records_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "company_id": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"email": string | null,"first_name": string | null,"id": string,"last_name": string | null,"phone": string | null,"phone_country": string | null,"phone_e164": string | null,"phone_ext": string | null,"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"email"?: string | null,"first_name"?: string | null,"id"?: string,"last_name"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"email"?: string | null,"first_name"?: string | null,"id"?: string,"last_name"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contacts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_services": {
                  Row: {
                    "billing": string,"created_at": string,"customer_id": string,"ended_on": string | null,"id": string,"name": string,"product_id": string | null,"quantity": number,"started_on": string,"status": string,"unit_amount_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing": string,"created_at"?: string,"customer_id": string,"ended_on"?: string | null,"id"?: string,"name": string,"product_id"?: string | null,"quantity"?: number,"started_on"?: string,"status"?: string,"unit_amount_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "billing"?: string,"created_at"?: string,"customer_id"?: string,"ended_on"?: string | null,"id"?: string,"name"?: string,"product_id"?: string | null,"quantity"?: number,"started_on"?: string,"status"?: string,"unit_amount_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_services_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_services_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "churned_at": string | null,"company_id": string | null,"created_at": string,"created_by": string | null,"custom_fields": NonNullable<Json>,"customer_since": string | null,"deleted_at": string | null,"email": string | null,"id": string,"lead_id": string | null,"monthly_price_cents": number,"name": string,"next_billing_date": string | null,"onboarding_checklist": NonNullable<Json>,"owner_id": string | null,"phone": string | null,"phone_country": string | null,"phone_e164": string | null,"phone_ext": string | null,"phone_search": string | null,"primary_contact_id": string | null,"project_status": string,"setup_fee_cents": number,"status": string,"subscription_plan": string | null,"tags": (string)[],"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "churned_at"?: string | null,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_fields"?: NonNullable<Json>,"customer_since"?: string | null,"deleted_at"?: string | null,"email"?: string | null,"id"?: string,"lead_id"?: string | null,"monthly_price_cents"?: number,"name": string,"next_billing_date"?: string | null,"onboarding_checklist"?: NonNullable<Json>,"owner_id"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"phone_search"?: never,"primary_contact_id"?: string | null,"project_status"?: string,"setup_fee_cents"?: number,"status"?: string,"subscription_plan"?: string | null,"tags"?: (string)[],"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "churned_at"?: string | null,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_fields"?: NonNullable<Json>,"customer_since"?: string | null,"deleted_at"?: string | null,"email"?: string | null,"id"?: string,"lead_id"?: string | null,"monthly_price_cents"?: number,"name"?: string,"next_billing_date"?: string | null,"onboarding_checklist"?: NonNullable<Json>,"owner_id"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"phone_search"?: never,"primary_contact_id"?: string | null,"project_status"?: string,"setup_fee_cents"?: number,"status"?: string,"subscription_plan"?: string | null,"tags"?: (string)[],"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: true
      referencedRelation: "leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_primary_contact_id_fkey"
      columns: ["primary_contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    }
                  ]
                },"deal_stage_history": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"deal_id": string,"from_stage_id": string | null,"id": string,"to_stage_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"deal_id": string,"from_stage_id"?: string | null,"id"?: string,"to_stage_id": string
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"deal_id"?: string,"from_stage_id"?: string | null,"id"?: string,"to_stage_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deal_stage_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deal_stage_history_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deal_stage_history_from_stage_id_fkey"
      columns: ["from_stage_id"]
isOneToOne: false
      referencedRelation: "pipeline_stages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deal_stage_history_to_stage_id_fkey"
      columns: ["to_stage_id"]
isOneToOne: false
      referencedRelation: "pipeline_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"deals": {
                  Row: {
                    "company_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"customer_id": string | null,"deleted_at": string | null,"expected_close_date": string | null,"follow_up_at": string | null,"id": string,"lead_id": string | null,"lost_at": string | null,"lost_reason": string | null,"mrr_cents": number,"next_action": string | null,"owner_id": string | null,"position": number,"probability": number | null,"stage_changed_at": string,"stage_id": string,"title": string,"updated_at": string,"value_cents": number,"won_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"deleted_at"?: string | null,"expected_close_date"?: string | null,"follow_up_at"?: string | null,"id"?: string,"lead_id"?: string | null,"lost_at"?: string | null,"lost_reason"?: string | null,"mrr_cents"?: number,"next_action"?: string | null,"owner_id"?: string | null,"position"?: number,"probability"?: number | null,"stage_changed_at"?: string,"stage_id": string,"title": string,"updated_at"?: string,"value_cents"?: number,"won_at"?: string | null
                  }
                  Update: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"deleted_at"?: string | null,"expected_close_date"?: string | null,"follow_up_at"?: string | null,"id"?: string,"lead_id"?: string | null,"lost_at"?: string | null,"lost_reason"?: string | null,"mrr_cents"?: number,"next_action"?: string | null,"owner_id"?: string | null,"position"?: number,"probability"?: number | null,"stage_changed_at"?: string,"stage_id"?: string,"title"?: string,"updated_at"?: string,"value_cents"?: number,"won_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "deals_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "pipeline_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"revoked_at": string | null,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_role_fkey"
      columns: ["role"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["key"]
    }
                  ]
                },"lead_submissions": {
                  Row: {
                    "created_at": string,"form_name": string | null,"form_type": string | null,"id": string,"idempotency_key": string | null,"ip_hash": string | null,"landing_page": string | null,"lead_id": string | null,"payload": NonNullable<Json>,"referrer": string | null,"reject_reason": string | null,"source": string | null,"status": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"form_name"?: string | null,"form_type"?: string | null,"id"?: string,"idempotency_key"?: string | null,"ip_hash"?: string | null,"landing_page"?: string | null,"lead_id"?: string | null,"payload"?: NonNullable<Json>,"referrer"?: string | null,"reject_reason"?: string | null,"source"?: string | null,"status": string,"user_agent"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"form_name"?: string | null,"form_type"?: string | null,"id"?: string,"idempotency_key"?: string | null,"ip_hash"?: string | null,"landing_page"?: string | null,"lead_id"?: string | null,"payload"?: NonNullable<Json>,"referrer"?: string | null,"reject_reason"?: string | null,"source"?: string | null,"status"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lead_submissions_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"leads": {
                  Row: {
                    "budget_range": string | null,"business_name": string | null,"company_id": string | null,"contact_id": string | null,"converted_customer_id": string | null,"created_at": string,"created_by": string | null,"custom_fields": NonNullable<Json>,"deleted_at": string | null,"email": string | null,"estimated_value_cents": number | null,"first_name": string | null,"first_touch_id": string | null,"follow_up_at": string | null,"id": string,"industry": string | null,"last_activity_at": string | null,"last_contacted_at": string | null,"last_form_type": string | null,"last_inbound_at": string | null,"last_name": string | null,"last_touch_id": string | null,"merged_into_id": string | null,"message": string | null,"owner_id": string | null,"phone": string | null,"phone_country": string | null,"phone_e164": string | null,"phone_ext": string | null,"phone_normalized": string | null,"phone_search": string | null,"possible_duplicate_of": string | null,"requested_service": string | null,"score": number,"source": string,"status": string,"tags": (string)[],"temperature": string,"temperature_override": boolean,"updated_at": string,"website": string | null,"compute_lead_score": number | null,"lead_display_name": string | null
                  }
                  ComputedFields: "compute_lead_score" | "lead_display_name"
                  Insert: {
                    "budget_range"?: string | null,"business_name"?: string | null,"company_id"?: string | null,"contact_id"?: string | null,"converted_customer_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_fields"?: NonNullable<Json>,"deleted_at"?: string | null,"email"?: string | null,"estimated_value_cents"?: number | null,"first_name"?: string | null,"first_touch_id"?: string | null,"follow_up_at"?: string | null,"id"?: string,"industry"?: string | null,"last_activity_at"?: string | null,"last_contacted_at"?: string | null,"last_form_type"?: string | null,"last_inbound_at"?: string | null,"last_name"?: string | null,"last_touch_id"?: string | null,"merged_into_id"?: string | null,"message"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"phone_normalized"?: string | null,"phone_search"?: never,"possible_duplicate_of"?: string | null,"requested_service"?: string | null,"score"?: number,"source"?: string,"status"?: string,"tags"?: (string)[],"temperature"?: string,"temperature_override"?: boolean,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "budget_range"?: string | null,"business_name"?: string | null,"company_id"?: string | null,"contact_id"?: string | null,"converted_customer_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_fields"?: NonNullable<Json>,"deleted_at"?: string | null,"email"?: string | null,"estimated_value_cents"?: number | null,"first_name"?: string | null,"first_touch_id"?: string | null,"follow_up_at"?: string | null,"id"?: string,"industry"?: string | null,"last_activity_at"?: string | null,"last_contacted_at"?: string | null,"last_form_type"?: string | null,"last_inbound_at"?: string | null,"last_name"?: string | null,"last_touch_id"?: string | null,"merged_into_id"?: string | null,"message"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"phone_country"?: string | null,"phone_e164"?: string | null,"phone_ext"?: string | null,"phone_normalized"?: string | null,"phone_search"?: never,"possible_duplicate_of"?: string | null,"requested_service"?: string | null,"score"?: number,"source"?: string,"status"?: string,"tags"?: (string)[],"temperature"?: string,"temperature_override"?: boolean,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "leads_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_converted_customer_fk"
      columns: ["converted_customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_first_touch_fk"
      columns: ["first_touch_id"]
isOneToOne: false
      referencedRelation: "attribution_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_last_touch_fk"
      columns: ["last_touch_id"]
isOneToOne: false
      referencedRelation: "attribution_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_merged_into_id_fkey"
      columns: ["merged_into_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_possible_duplicate_of_fkey"
      columns: ["possible_duplicate_of"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"notes": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"customer_id": string | null,"deal_id": string | null,"id": string,"lead_id": string | null,"pinned": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"customer_id"?: string | null,"deal_id"?: string | null,"id"?: string,"lead_id"?: string | null,"pinned"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"customer_id"?: string | null,"deal_id"?: string | null,"id"?: string,"lead_id"?: string | null,"pinned"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"id": string,"link": string | null,"read_at": string | null,"title": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"link"?: string | null,"read_at"?: string | null,"title": string,"type": string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"link"?: string | null,"read_at"?: string | null,"title"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"pipeline_stages": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"is_active": boolean,"kind": string,"name": string,"position": number,"probability": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"name": string,"position": number,"probability": number,"updated_at"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"name"?: string,"position"?: number,"probability"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"products": {
                  Row: {
                    "billing_interval": string | null,"created_at": string,"currency": string,"description": string,"id": string,"is_active": boolean,"kind": string,"name": string,"stripe_price_id": string | null,"stripe_product_id": string | null,"unit_amount_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_interval"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"kind": string,"name": string,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"unit_amount_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "billing_interval"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"name"?: string,"stripe_price_id"?: string | null,"stripe_product_id"?: string | null,"unit_amount_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"email": string,"full_name": string,"id": string,"is_active": boolean,"role": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"email": string,"full_name"?: string,"id": string,"is_active"?: boolean,"role"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"role"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_role_fkey"
      columns: ["role"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["key"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "bucket": string,"hits": number,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"hits"?: number,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"hits"?: number,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"roles": {
                  Row: {
                    "created_at": string,"description": string,"key": string,"name": string,"rank": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"key": string,"name": string,"rank": number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"key"?: string,"name"?: string,"rank"?: number
                  }
                  Relationships: [
                    
                  ]
                },"tasks": {
                  Row: {
                    "assignee_id": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"deal_id": string | null,"description": string | null,"due_at": string | null,"id": string,"lead_id": string | null,"parent_task_id": string | null,"priority": string,"recurrence": string | null,"source": string,"status": string,"title": string,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"deal_id"?: string | null,"description"?: string | null,"due_at"?: string | null,"id"?: string,"lead_id"?: string | null,"parent_task_id"?: string | null,"priority"?: string,"recurrence"?: string | null,"source"?: string,"status"?: string,"title": string,"type"?: string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"deal_id"?: string | null,"description"?: string | null,"due_at"?: string | null,"id"?: string,"lead_id"?: string | null,"parent_task_id"?: string | null,"priority"?: string,"recurrence"?: string | null,"source"?: string,"status"?: string,"title"?: string,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_parent_task_id_fkey"
      columns: ["parent_task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "appointment_title":
{ Args: { "a": Omit<Database["public"]['Tables']["appointments"]['Row'], Database["public"]['Tables']["appointments"]['ComputedFields']> }; Returns: string
                           },
"can_write":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"compute_lead_score":
{ Args: { "l": Omit<Database["public"]['Tables']["leads"]['Row'], Database["public"]['Tables']["leads"]['ComputedFields']> }; Returns: number
                           },
"convert_lead_to_customer":
{ Args: { "p_lead_id": string,"p_mrr_cents"?: number }; Returns: string
                           },
"current_user_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"dashboard_metrics":
{ Args: { "p_from": string,"p_to": string,"p_tz"?: string }; Returns: Json
                           },
"global_search":
{ Args: { "max_results"?: number,"q": string }; Returns: {
              "id": string,"kind": string,"phone": string,"phone_country": string,"phone_e164": string,"phone_ext": string,"subtitle": string,"title": string
            }[]
                           },
"has_role":
{ Args: { "min_role": string }; Returns: boolean
                           },
"hit_rate_limit":
{ Args: { "p_bucket": string,"p_max": number,"p_window_seconds": number }; Returns: boolean
                           },
"ingest_lead_submission":
{ Args: { "p": Json,"p_ip_hash"?: string,"p_user_agent"?: string }; Returns: Json
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_backend":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"lead_display_name":
{ Args: { "l": Omit<Database["public"]['Tables']["leads"]['Row'], Database["public"]['Tables']["leads"]['ComputedFields']> }; Returns: string
                           },
"log_rejected_submission":
{ Args: { "p": Json,"p_ip_hash"?: string,"p_reason": string,"p_user_agent"?: string }; Returns: string
                           },
"merge_leads":
{ Args: { "p_duplicate": string,"p_primary": string }; Returns: string
                           },
"normalize_phone":
{ Args: { "p": string }; Returns: string
                           },
"notify_team":
{ Args: { "p_body": string,"p_link": string,"p_min_role"?: string,"p_title": string,"p_type": string }; Returns: undefined
                           },
"rescore_leads":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"setting":
{ Args: { "p_key": string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
