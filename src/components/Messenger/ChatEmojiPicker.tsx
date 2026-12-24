import React, { useEffect, useRef, useState } from "react";
import { Smile } from "lucide-react";
import { cn } from "../../lib/utils";

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: string[];
}

const CHAT_EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "smiles",
    label: "Смайлы",
    icon: "😀",
    emojis: [
      "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣",
      "😊", "😇", "🙂", "😉", "😌", "😍", "🥰", "😘",
      "😋", "😜", "🤪", "🤨", "🧐", "🤓", "😎", "🤩",
      "🥳", "😏", "😒", "😞", "😔", "😟", "😕", "🙁",
      "🥺", "😢", "😭", "😤", "😠", "🤯", "😳", "😱",
      "🤗", "🤔", "🤭", "🤫", "😶", "😐", "😬", "🙄",
      "😴", "🤝", "🙏", "💪"
    ]
  },
  {
    id: "gestures",
    label: "Жесты",
    icon: "👍",
    emojis: [
      "👍", "👎", "👌", "🤏", "✌️", "🤞", "🤟", "🤙",
      "👏", "🙌", "👐", "🤲", "👉", "👈", "👆", "👇",
      "☝️", "✋", "🤚", "👋", "🫶", "👀", "🙋‍♂️", "🙋‍♀️",
      "👨‍🔧", "👩‍💼", "👷‍♂️", "👷‍♀️"
    ]
  },
  {
    id: "work",
    label: "Работа и мебель",
    icon: "📐",
    emojis: [
      "📐", "📏", "🛠️", "🔧", "🔨", "🪚", "🪛", "🧰",
      "🧱", "🪵", "🪑", "🛋️", "🛏️", "🚪", "🪟", "📦",
      "📋", "📌", "📍", "✅", "☑️", "✔️", "❌", "⚠️",
      "❗", "❓", "💡", "🔥", "⭐", "✨", "💰", "💳",
      "🧾", "📈", "📞", "📧", "💬", "📎", "📅", "⏰",
      "🚚", "🏠", "🏢"
    ]
  },
  {
    id: "hearts",
    label: "Символы",
    icon: "❤️",
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍",
      "💯", "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "➕",
      "➖", "➡️", "⬅️", "⬆️", "⬇️", "🔄"
    ]
  }
];

interface ChatEmojiPickerProps {
  onSelect: (emoji: string) => void;
  align?: "left" | "right";
  buttonClassName?: string;
  title?: string;
}

export const ChatEmojiPicker: React.FC<ChatEmojiPickerProps> = ({
  onSelect,
  align = "left",
  buttonClassName,
  title = "Вставить эмодзи"
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>("smiles");
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  const currentCat =
    CHAT_EMOJI_CATEGORIES.find((c) => c.id === activeCategory) || CHAT_EMOJI_CATEGORIES[0];

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer",
          isOpen
            ? "bg-blue-100 text-blue-700"
            : "bg-slate-100 hover:bg-slate-200 text-slate-600",
          buttonClassName
        )}
        title={title}
        aria-label={title}
      >
        <Smile className="w-4 h-4" />
      </button>

      {isOpen && (
        <div
          className={cn(
            "absolute bottom-full mb-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          <div className="flex items-center gap-1 px-2 pt-2 pb-1.5 border-b border-slate-100 bg-slate-50/70">
            {CHAT_EMOJI_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={cn(
                  "flex-1 py-1 px-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer truncate",
                  activeCategory === cat.id
                    ? "bg-white text-slate-900 shadow-2xs border border-slate-200"
                    : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                )}
                title={cat.label}
              >
                <span className="text-sm leading-none">{cat.icon}</span>
                <span className="hidden sm:inline truncate">{cat.label}</span>
              </button>
            ))}
          </div>

          <div className="p-2 max-h-52 overflow-y-auto grid grid-cols-8 gap-0.5">
            {currentCat.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSelect(emoji)}
                className="h-8 rounded-lg hover:bg-slate-100 active:scale-95 flex items-center justify-center text-lg transition-all cursor-pointer select-none"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
