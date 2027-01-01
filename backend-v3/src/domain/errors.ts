export type DomainErrorCode =
  | "invalid_maker"
  | "invalid_amount"
  | "unknown_cohort"
  | "too_many_shares"
  | "unknown_campaign"
  | "order_expired"
  | "stale_order"
  | "unknown_payout"
  | "nonce_invalidated"
  | "duplicate_order"
  | "duplicate_nonce"
  | "invalid_signature"
  | "not_creator"
  | "stale_auth"
  | "superseded"
  | "too_many_changes"
  | "invalid_metadata"
  | "invalid_sign_in"
  | "signed_out"
  | "invalid_comment"
  | "unknown_comment"
  | "not_allowed"
  | "too_many_comments"
  | "invalid_update"
  | "too_many_updates"
  | "too_many_requests"
  | "cover_mismatch"
  | "cover_too_large"
  | "unsupported_cover_type"
  | "storage_unconfigured"
  | "storage_unavailable"
  | "chain_unavailable";

/**
 * Business-rule violation; the HTTP layer maps codes to status codes. `cause` keeps the failure
 * behind the `*_unavailable` codes, so the log can say what actually broke.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "DomainError";
  }
}
