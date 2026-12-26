/* Emonium shared-database configuration.
   The publishable (anon) key is designed to be public in browser code —
   the database Row Level Security rules in supabase/schema.sql are what
   actually protect the data. Never put the service_role/secret key here. */
window.EMONIUM_CONFIG = {
  url: 'https://balhlzymnbwbyrkqspgi.supabase.co',
  key: 'sb_publishable_pngfFbTXr3DG-al31-xMFA_8tDo6umF'
};
