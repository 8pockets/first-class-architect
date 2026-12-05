const JAPANESE_SHEET_TITLES: Readonly<Record<string, string>> = {
  Meta: "システム情報",
  Topics: "旧教材の論点",
  Lessons: "旧教材",
  Questions: "旧学習の問題",
  Sources: "旧教材の出典",
  Settings: "旧学習の設定",
  Attempts: "旧学習の回答履歴",
  LessonEvents: "旧教材の学習履歴",
  SteelJournal: "学習記録",
  SteelQuestions: "鉄骨構造の問題一覧",
};

export function japaneseSheetTitle(tab: string) {
  return Object.hasOwn(JAPANESE_SHEET_TITLES, tab) ? JAPANESE_SHEET_TITLES[tab] : tab;
}

export const CATALOG_HEADERS = {
  Meta: ["key", "value"],
  Topics: ["topic_id", "subject", "parent_id", "title", "summary", "prerequisite_ids_json", "exam_weight", "status", "sort_order"],
  Lessons: ["lesson_id", "revision", "topic_id", "title", "body_markdown", "diagram_key", "estimated_minutes", "source_ids_json", "status"],
  Questions: ["question_id", "revision", "topic_id", "format", "stem", "choices_json", "correct_choice_id", "explanation_markdown", "difficulty", "exam_year", "exam_item", "source_ids_json", "valid_from", "valid_until", "status"],
  Sources: ["source_id", "title", "locator", "source_type", "license_note", "verified_at"],
} as const;

export const LEARNING_HEADERS = {
  Meta: ["key", "value"],
  Settings: ["user_id", "target_exam_date", "daily_minutes", "timezone", "updated_at"],
  Attempts: ["event_id", "user_id", "question_id", "question_revision", "topic_id", "mode", "selected_choice_id", "correct_choice_id", "is_correct", "confidence", "elapsed_ms", "answered_at", "received_at"],
  LessonEvents: ["event_id", "user_id", "lesson_id", "lesson_revision", "event_type", "occurred_at", "received_at"],
} as const;

export const STEEL_HEADERS = {
  SteelJournal: ["owner_key", "operation_id", "kind", "question_id", "question_revision",
    "occurred_at", "study_day", "answer", "correct", "independent", "record_key",
    "value", "deleted", "modified_at", "parent_ids_json"],
} as const;
