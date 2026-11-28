import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// 環境変数が未設定のとき（ローカルでの見た目確認など）は null。画面はサンプルデータで表示する
export const supabase = url && anonKey ? createClient(url, anonKey) : null;
