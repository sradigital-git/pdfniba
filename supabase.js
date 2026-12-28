import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

export const SUPABASE_URL = "https://jjyynshpgqoizexywxml.supabase.co";
export const SUPABASE_KEY = "sb_publishable_C2nirxCSj2YoNVk_jAk0Og_2DIFKhs6";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
