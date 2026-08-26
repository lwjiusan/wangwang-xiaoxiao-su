import { useEffect } from "react";
import type { Role } from "./types";

export const EFFECT_TYPES = ["hug", "care", "cheer", "night"] as const;
export type EffectType = typeof EFFECT_TYPES[number];

export interface EffectPlaybackEvent {
  eventId: string;
  effect: EffectType;
  sender?: Role;
}

export function isEffectType(value: unknown): value is EffectType {
  return typeof value === "string" && EFFECT_TYPES.includes(value as EffectType);
}

const labels: Record<EffectType, string> = {
  hug: "抱抱你",
  care: "辛苦啦",
  cheer: "加油呀",
  night: "晚安哦"
};

const descriptions: Record<EffectType, string> = {
  hug: "穿过屏幕，给你一个大大的拥抱",
  care: "给你递来一杯暖暖的关心",
  cheer: "和你击个掌，你一定可以的",
  night: "靠在一起，今晚做个甜甜的梦"
};

const roleName = (role: Role) => role === "wangwang" ? "望望" : "晓晓";

export function InteractionEffect({ event, recipient, onClose }: {
  event: EffectPlaybackEvent;
  recipient: Role;
  onClose: () => void;
}) {
  const sender: Role = event.sender || (recipient === "wangwang" ? "xiaoxiao" : "wangwang");

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  return <div className="effect-overlay" role="dialog" aria-modal="true" aria-label={`${labels[event.effect]}互动动画`}>
    <section className="effect-stage" data-effect={event.effect}>
      <button className="effect-close" type="button" onClick={onClose} aria-label="关闭动画">×</button>
      <div className="effect-halo effect-halo-one" aria-hidden="true" />
      <div className="effect-halo effect-halo-two" aria-hidden="true" />
      <div className="effect-character" aria-hidden="true" />
      <div className="effect-particles" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <span key={index} />)}
      </div>
      <div className="effect-copy">
        <strong>{roleName(recipient)}，{labels[event.effect]}</strong>
        <span>{roleName(sender)}{descriptions[event.effect]}</span>
      </div>
      <button className="effect-return" type="button" onClick={onClose}>回到传递想念</button>
    </section>
  </div>;
}
