import * as migration_20260528_add_missing_tables from './20260528_add_missing_tables'
import * as migration_20260624_add_page_columns from './20260624_add_page_columns'
import * as migration_20260629_tags_free_text from './20260629_tags_free_text'
import * as migration_20260710_free_transfer_peak from './20260710_free_transfer_peak'
import * as migration_20260714_seo_meta_keywords_and_site_meta from './20260714_seo_meta_keywords_and_site_meta'
import * as migration_20260714b_seo_meta_keywords_all_collections from './20260714b_seo_meta_keywords_all_collections'
import * as migration_20260714c_seo_meta_keywords_versions_tables from './20260714c_seo_meta_keywords_versions_tables'
import * as migration_20260714d_guides_bio_jsonb from './20260714d_guides_bio_jsonb'
import * as migration_20260716_customers_native_auth from './20260716_customers_native_auth'
import * as migration_20260716b_preferences_rels_customers from './20260716b_preferences_rels_customers'
import * as migration_20260716c_transport_map_link from './20260716c_transport_map_link'
import * as migration_20260716d_testimonials_role from './20260716d_testimonials_role'
import * as migration_20260716e_testimonials_instagram from './20260716e_testimonials_instagram'
import * as migration_20260718_about_hero_image_position from './20260718_about_hero_image_position'
import * as migration_20260719_booking_steps from './20260719_booking_steps'
import * as migration_20260719b_email_marketing_platform from './20260719b_email_marketing_platform'
import * as migration_20260720_free_transfer_return_date from './20260720_free_transfer_return_date'
import * as migration_20260720b_email_marketing_tables from './20260720b_email_marketing_tables'
import * as migration_20260721_email_settings_global from './20260721_email_settings_global'
import * as migration_20260723_early_bird_spots_remaining from './20260723_early_bird_spots_remaining'
import * as migration_20260727_travel_stats_table from './20260727_travel_stats_table'
import * as migration_20260727b_travel_stats_rels_columns from './20260727b_travel_stats_rels_columns'
import * as migration_20260729_customers_sessions_table from './20260729_customers_sessions_table'
import * as migration_20260731_registrations_manual_confirm_paid from './20260731_registrations_manual_confirm_paid'
import * as migration_20260801_booking_deadline from './20260801_booking_deadline'
import * as migration_20260803_footer_tiktok_followers from './20260803_footer_tiktok_followers'
import * as migration_20260806_discount_codes_applicable_scope from './20260806_discount_codes_applicable_scope'
import * as migration_20260807_programs_hero_gallery from './20260807_programs_hero_gallery'
import * as migration_20260807b_programs_free_transfer from './20260807b_programs_free_transfer'
import * as migration_20260807c_programs_why_visit from './20260807c_programs_why_visit'
import * as migration_20260807d_programs_intro_text from './20260807d_programs_intro_text'
import * as migration_20260808_euro_only_currency from './20260808_euro_only_currency'
import * as migration_20260810_archive_expired_programs from './20260810_archive_expired_programs'
import * as migration_20260810b_gift_voucher_scheduled_delivery from './20260810b_gift_voucher_scheduled_delivery'
import * as migration_20260810c_vouchers_send_today_label from './20260810c_vouchers_send_today_label'
import * as migration_20260811_customer_profile_fields from './20260811_customer_profile_fields'
import * as migration_20260812_resend_delivery_tracking from './20260812_resend_delivery_tracking'
import * as migration_20260813_waitlist_customer_relationship from './20260813_waitlist_customer_relationship'
import * as migration_20260814_order_spot_decrement_marker from './20260814_order_spot_decrement_marker'
import * as migration_20260831_customer_email_verification from './20260831_customer_email_verification'
import * as migration_20260831b_customer_verification_column_name from './20260831b_customer_verification_column_name'
import * as migration_20260902_order_checkout_state from './20260902_order_checkout_state'
import * as migration_20260902_stripe_webhook_events from './20260902_stripe_webhook_events'
import * as migration_20260902_checkout_promotion_reservations from './20260902_checkout_promotion_reservations'
import * as migration_20260902_installment_attempts from './20260902_installment_attempts'
import * as migration_20260902_abandoned_carts_customer from './20260902_abandoned_carts_customer'
import * as migration_20260902_favorites_customer from './20260902_favorites_customer'
import * as migration_20260902_order_payment_monotonicity from './20260902_order_payment_monotonicity'
import * as migration_20260918_carpool_rides from './20260918_carpool_rides'
import * as migration_20260918_carpool_checkout_link from './20260918_carpool_checkout_link'
import * as migration_20260918_carpool_idempotency from './20260918_carpool_idempotency'
import * as migration_20260921_hero_image_positions from './20260921_hero_image_positions'
import * as migration_20260921b_hero_image_positions_versions from './20260921b_hero_image_positions_versions'
import * as migration_20260923_campaign_resend_message_ids from './20260923_campaign_resend_message_ids'
import * as migration_20260924_departure_dates from './20260924_departure_dates'
import * as migration_20261015_min_participants from './20261015_min_participants'
import * as migration_20261110_per_date_early_bird from './20261110_per_date_early_bird'
import * as migration_20261110b_per_date_spots from './20261110b_per_date_spots'
import * as migration_20261110c_per_date_eb_deadline from './20261110c_per_date_eb_deadline'
import * as migration_20261122_order_transfer_fields from './20261122_order_transfer_fields'
import * as migration_20261125_order_transfer_start_date from './20261125_order_transfer_start_date'
import * as migration_20261211_registration_start_date from './20261211_registration_start_date'
import * as migration_20261212_departure_early_bird_quota from './20261212_departure_early_bird_quota'

export const migrations = [
  {
    up: migration_20260528_add_missing_tables.up,
    down: migration_20260528_add_missing_tables.down,
    name: '20260528_add_missing_tables',
  },
  {
    up: migration_20260624_add_page_columns.up,
    down: migration_20260624_add_page_columns.down,
    name: '20260624_add_page_columns',
  },
  {
    up: migration_20260629_tags_free_text.up,
    down: migration_20260629_tags_free_text.down,
    name: '20260629_tags_free_text',
  },
  {
    up: migration_20260710_free_transfer_peak.up,
    down: migration_20260710_free_transfer_peak.down,
    name: '20260710_free_transfer_peak',
  },
  {
    up: migration_20260714_seo_meta_keywords_and_site_meta.up,
    down: migration_20260714_seo_meta_keywords_and_site_meta.down,
    name: '20260714_seo_meta_keywords_and_site_meta',
  },
  {
    up: migration_20260714b_seo_meta_keywords_all_collections.up,
    down: migration_20260714b_seo_meta_keywords_all_collections.down,
    name: '20260714b_seo_meta_keywords_all_collections',
  },
  {
    up: migration_20260714c_seo_meta_keywords_versions_tables.up,
    down: migration_20260714c_seo_meta_keywords_versions_tables.down,
    name: '20260714c_seo_meta_keywords_versions_tables',
  },
  {
    up: migration_20260714d_guides_bio_jsonb.up,
    down: migration_20260714d_guides_bio_jsonb.down,
    name: '20260714d_guides_bio_jsonb',
  },
  {
    up: migration_20260716_customers_native_auth.up,
    down: migration_20260716_customers_native_auth.down,
    name: '20260716_customers_native_auth',
  },
  {
    up: migration_20260716b_preferences_rels_customers.up,
    down: migration_20260716b_preferences_rels_customers.down,
    name: '20260716b_preferences_rels_customers',
  },
  {
    up: migration_20260716c_transport_map_link.up,
    down: migration_20260716c_transport_map_link.down,
    name: '20260716c_transport_map_link',
  },
  {
    up: migration_20260716d_testimonials_role.up,
    down: migration_20260716d_testimonials_role.down,
    name: '20260716d_testimonials_role',
  },
  {
    up: migration_20260716e_testimonials_instagram.up,
    down: migration_20260716e_testimonials_instagram.down,
    name: '20260716e_testimonials_instagram',
  },
  {
    up: migration_20260718_about_hero_image_position.up,
    down: migration_20260718_about_hero_image_position.down,
    name: '20260718_about_hero_image_position',
  },
  {
    up: migration_20260719_booking_steps.up,
    down: migration_20260719_booking_steps.down,
    name: '20260719_booking_steps',
  },
  {
    up: migration_20260719b_email_marketing_platform.up,
    down: migration_20260719b_email_marketing_platform.down,
    name: '20260719b_email_marketing_platform',
  },
  {
    up: migration_20260720_free_transfer_return_date.up,
    down: migration_20260720_free_transfer_return_date.down,
    name: '20260720_free_transfer_return_date',
  },
  {
    up: migration_20260720b_email_marketing_tables.up,
    down: migration_20260720b_email_marketing_tables.down,
    name: '20260720b_email_marketing_tables',
  },
  {
    up: migration_20260721_email_settings_global.up,
    down: migration_20260721_email_settings_global.down,
    name: '20260721_email_settings_global',
  },
  {
    up: migration_20260723_early_bird_spots_remaining.up,
    down: migration_20260723_early_bird_spots_remaining.down,
    name: '20260723_early_bird_spots_remaining',
  },
  {
    up: migration_20260727_travel_stats_table.up,
    down: migration_20260727_travel_stats_table.down,
    name: '20260727_travel_stats_table',
  },
  {
    up: migration_20260727b_travel_stats_rels_columns.up,
    down: migration_20260727b_travel_stats_rels_columns.down,
    name: '20260727b_travel_stats_rels_columns',
  },
  {
    up: migration_20260729_customers_sessions_table.up,
    down: migration_20260729_customers_sessions_table.down,
    name: '20260729_customers_sessions_table',
  },
  {
    up: migration_20260731_registrations_manual_confirm_paid.up,
    down: migration_20260731_registrations_manual_confirm_paid.down,
    name: '20260731_registrations_manual_confirm_paid',
  },
  {
    up: migration_20260801_booking_deadline.up,
    down: migration_20260801_booking_deadline.down,
    name: '20260801_booking_deadline',
  },
  {
    up: migration_20260803_footer_tiktok_followers.up,
    down: migration_20260803_footer_tiktok_followers.down,
    name: '20260803_footer_tiktok_followers',
  },
  {
    up: migration_20260806_discount_codes_applicable_scope.up,
    down: migration_20260806_discount_codes_applicable_scope.down,
    name: '20260806_discount_codes_applicable_scope',
  },
  {
    up: migration_20260807_programs_hero_gallery.up,
    down: migration_20260807_programs_hero_gallery.down,
    name: '20260807_programs_hero_gallery',
  },
  {
    up: migration_20260807b_programs_free_transfer.up,
    down: migration_20260807b_programs_free_transfer.down,
    name: '20260807b_programs_free_transfer',
  },
  {
    up: migration_20260807c_programs_why_visit.up,
    down: migration_20260807c_programs_why_visit.down,
    name: '20260807c_programs_why_visit',
  },
  {
    up: migration_20260807d_programs_intro_text.up,
    down: migration_20260807d_programs_intro_text.down,
    name: '20260807d_programs_intro_text',
  },
  {
    up: migration_20260808_euro_only_currency.up,
    down: migration_20260808_euro_only_currency.down,
    name: '20260808_euro_only_currency',
  },
  {
    up: migration_20260810_archive_expired_programs.up,
    down: migration_20260810_archive_expired_programs.down,
    name: '20260810_archive_expired_programs',
  },
  {
    up: migration_20260810b_gift_voucher_scheduled_delivery.up,
    down: migration_20260810b_gift_voucher_scheduled_delivery.down,
    name: '20260810b_gift_voucher_scheduled_delivery',
  },
  {
    up: migration_20260810c_vouchers_send_today_label.up,
    down: migration_20260810c_vouchers_send_today_label.down,
    name: '20260810c_vouchers_send_today_label',
  },
  {
    up: migration_20260811_customer_profile_fields.up,
    down: migration_20260811_customer_profile_fields.down,
    name: '20260811_customer_profile_fields',
  },
  {
    up: migration_20260812_resend_delivery_tracking.up,
    down: migration_20260812_resend_delivery_tracking.down,
    name: '20260812_resend_delivery_tracking',
  },
  {
    up: migration_20260813_waitlist_customer_relationship.up,
    down: migration_20260813_waitlist_customer_relationship.down,
    name: '20260813_waitlist_customer_relationship',
  },
  {
    up: migration_20260814_order_spot_decrement_marker.up,
    down: migration_20260814_order_spot_decrement_marker.down,
    name: '20260814_order_spot_decrement_marker',
  },
  {
    up: migration_20260831_customer_email_verification.up,
    down: migration_20260831_customer_email_verification.down,
    name: '20260831_customer_email_verification',
  },
  {
    up: migration_20260831b_customer_verification_column_name.up,
    down: migration_20260831b_customer_verification_column_name.down,
    name: '20260831b_customer_verification_column_name',
  },
  {
    up: migration_20260902_order_checkout_state.up,
    down: migration_20260902_order_checkout_state.down,
    name: '20260902_order_checkout_state',
  },
  {
    up: migration_20260902_stripe_webhook_events.up,
    down: migration_20260902_stripe_webhook_events.down,
    name: '20260902_stripe_webhook_events',
  },
  {
    up: migration_20260902_checkout_promotion_reservations.up,
    down: migration_20260902_checkout_promotion_reservations.down,
    name: '20260902_checkout_promotion_reservations',
  },
  {
    up: migration_20260902_installment_attempts.up,
    down: migration_20260902_installment_attempts.down,
    name: '20260902_installment_attempts',
  },
  {
    up: migration_20260902_abandoned_carts_customer.up,
    down: migration_20260902_abandoned_carts_customer.down,
    name: '20260902_abandoned_carts_customer',
  },
  {
    up: migration_20260902_favorites_customer.up,
    down: migration_20260902_favorites_customer.down,
    name: '20260902_favorites_customer',
  },
  {
    up: migration_20260902_order_payment_monotonicity.up,
    down: migration_20260902_order_payment_monotonicity.down,
    name: '20260902_order_payment_monotonicity',
  },
  {
    up: migration_20260918_carpool_rides.up,
    down: migration_20260918_carpool_rides.down,
    name: '20260918_carpool_rides',
  },
  {
    up: migration_20260918_carpool_checkout_link.up,
    down: migration_20260918_carpool_checkout_link.down,
    name: '20260918_carpool_checkout_link',
  },
  {
    up: migration_20260918_carpool_idempotency.up,
    down: migration_20260918_carpool_idempotency.down,
    name: '20260918_carpool_idempotency',
  },
  {
    up: migration_20260921_hero_image_positions.up,
    down: migration_20260921_hero_image_positions.down,
    name: '20260921_hero_image_positions',
  },
  {
    up: migration_20260921b_hero_image_positions_versions.up,
    down: migration_20260921b_hero_image_positions_versions.down,
    name: '20260921b_hero_image_positions_versions',
  },
  {
    up: migration_20260923_campaign_resend_message_ids.up,
    down: migration_20260923_campaign_resend_message_ids.down,
    name: '20260923_campaign_resend_message_ids',
  },
  {
    up: migration_20260924_departure_dates.up,
    down: migration_20260924_departure_dates.down,
    name: '20260924_departure_dates',
  },
  {
    up: migration_20261015_min_participants.up,
    down: migration_20261015_min_participants.down,
    name: '20261015_min_participants',
  },
  {
    up: migration_20261110_per_date_early_bird.up,
    down: migration_20261110_per_date_early_bird.down,
    name: '20261110_per_date_early_bird',
  },
  {
    up: migration_20261110b_per_date_spots.up,
    down: migration_20261110b_per_date_spots.down,
    name: '20261110b_per_date_spots',
  },
  {
    up: migration_20261110c_per_date_eb_deadline.up,
    down: migration_20261110c_per_date_eb_deadline.down,
    name: '20261110c_per_date_eb_deadline',
  },
  {
    up: migration_20261122_order_transfer_fields.up,
    down: migration_20261122_order_transfer_fields.down,
    name: '20261122_order_transfer_fields',
  },
  {
    up: migration_20261125_order_transfer_start_date.up,
    down: migration_20261125_order_transfer_start_date.down,
    name: '20261125_order_transfer_start_date',
  },
  {
    up: migration_20261211_registration_start_date.up,
    down: migration_20261211_registration_start_date.down,
    name: '20261211_registration_start_date',
  },
  {
    up: migration_20261212_departure_early_bird_quota.up,
    down: migration_20261212_departure_early_bird_quota.down,
    name: '20261212_departure_early_bird_quota',
  },
]
