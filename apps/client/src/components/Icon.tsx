import type { ComponentType, SVGProps } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, BarChart3, Bell, Building2, Camera, Check, ChevronLeft, ChevronRight, CircleDollarSign, Clipboard, Coins,
  CreditCard, FileText, Globe, ImageIcon, KeyRound, Landmark, Lock, Mail, MapPin, MessageSquare, Moon, Paperclip, Radio, Receipt, RefreshCw, Scale, Search,
  Settings, Smartphone, Sparkles, Star, Store, Sun, Tag, Truck, Upload, User, Users, X, Ban, Car, Calculator, Send, IdCard, Package, TrendingUp, Map, PartyPopper, Hand,
} from 'lucide-react';

export type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string }>;

/**
 * Direction-aware icons. Only *directional* glyphs (arrows, chevrons, "next/back") are mirrored in RTL;
 * everything else (car, user, settings, logo…) is rendered as-is.
 */
const flip = 'rtl:-scale-x-100';
export const ArrowForward = ({ className = '', ...p }: SVGProps<SVGSVGElement>) => <ArrowRight aria-hidden className={`${flip} ${className}`} {...p} />;
export const ArrowBack = ({ className = '', ...p }: SVGProps<SVGSVGElement>) => <ArrowLeft aria-hidden className={`${flip} ${className}`} {...p} />;
export const ChevronForward = ({ className = '', ...p }: SVGProps<SVGSVGElement>) => <ChevronRight aria-hidden className={`${flip} ${className}`} {...p} />;
export const ChevronBack = ({ className = '', ...p }: SVGProps<SVGSVGElement>) => <ChevronLeft aria-hidden className={`${flip} ${className}`} {...p} />;

/** Emoji → Lucide, so existing data/config that still uses emoji (nav tuples, props) renders as consistent line icons. */
const MAP: Record<string, IconType> = {
  '🚗': Car, '🚙': Car, '🚘': Car, '📋': Clipboard, '🏪': Store, '⚠': AlertTriangle, '🔒': Lock, '📱': Smartphone, '💬': MessageSquare, '★': Star, '⭐': Star,
  '🧾': Receipt, '📝': FileText, '📍': MapPin, '💰': CircleDollarSign, '👥': Users, '🔔': Bell, '📷': Camera, '📸': Camera, '📡': Radio, '📊': BarChart3, '📄': FileText, '📑': FileText,
  '💸': Coins, '🪙': Coins, '💳': CreditCard, '🏷': Tag, '🏷️': Tag, '🏦': Landmark, '⬆️': Upload, '✉️': Mail, '📨': Send, '⚖️': Scale, '🪪': IdCard, '🧮': Calculator, '🚫': Ban,
  '🚚': Truck, '🗺️': Map, '🖼️': ImageIcon, '🔑': KeyRound, '🔍': Search, '🔁': RefreshCw, '📦': Package, '📎': Paperclip, '📈': TrendingUp, '👤': User, '🎉': PartyPopper,
  '🌙': Moon, '🌍': Globe, '✨': Sparkles, '✅': BadgeCheck, '⚙️': Settings, '☀️': Sun, '✓': Check, '✕': X, '👋': Hand, '🏢': Building2,
};
/** Render an icon from an emoji key (falls back to the raw text when unknown). */
export function Ico({ e, className = 'h-4 w-4', ...p }: { e: string; className?: string } & SVGProps<SVGSVGElement>) {
  const I = MAP[e];
  return I ? <I aria-hidden className={`shrink-0 ${className}`} {...p} /> : <span aria-hidden>{e}</span>;
}
