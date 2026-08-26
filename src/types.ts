export type Role = "wangwang" | "xiaoxiao";
export type EntryType = "diary" | "post" | "event" | "memory" | "wish";

export interface Entry {
  id: string;
  type: EntryType;
  author: Role;
  title: string;
  content: string;
  event_date: string | null;
  photo_key: string | null;
  completed: number;
  created_at: string;
}

export interface Mood {
  role: Role;
  mood: string;
  message: string;
  need: string;
  mood_date: string;
}

export interface Interaction {
  id: string;
  sender: Role;
  kind: string;
  effect: "hug" | "care" | "cheer" | "night" | null;
  created_at: string;
}

export interface Bootstrap {
  role: Role;
  entries: Entry[];
  moods: Mood[];
  interactions: Interaction[];
  vapidPublicKey: string;
  serverTime: string;
}
