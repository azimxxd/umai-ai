/**
 * Single icon entry point: Phosphor (bold) under stable app names.
 * Components import from "@/components/icons" only, never from an icon package
 * directly, so the set stays consistent and swappable.
 */
import { forwardRef } from "react";
import type { Icon as PhosphorIcon, IconProps } from "@phosphor-icons/react";
import {
  ArrowCounterClockwise,
  ArrowLeft as PArrowLeft,
  ArrowRight as PArrowRight,
  ArrowsClockwise,
  Backspace,
  BookOpen as PBookOpen,
  Camera as PCamera,
  Check as PCheck,
  CheckCircle,
  CircleNotch,
  DownloadSimple,
  Export,
  Flame as PFlame,
  House as PHouse,
  Image as PImage,
  Images as PImages,
  Key,
  Microphone,
  Pause as PPause,
  Play as PPlay,
  PlayCircle as PPlayCircle,
  Question,
  ShieldCheck as PShieldCheck,
  SkipForward as PSkipForward,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  Square as PSquare,
  SquaresFour,
  Stack,
  Star as PStar,
  TextT,
  ThumbsUp as PThumbsUp,
  Trophy as PTrophy,
  UploadSimple,
  User,
  Wind as PWind,
  X as PX,
  WarningCircle as P_AlertCircle,
  Warning as P_AlertTriangle,
  Medal as P_Award,
  CalendarHeart as P_CalendarHeart,
  CaretDown as P_ChevronDown,
  CaretRight as P_ChevronRight,
  Clock as P_Clock,
  Barbell as P_Dumbbell,
  Ear as P_Ear,
  Eye as P_Eye,
  GraduationCap as P_GraduationCap,
  Headphones as P_Headphones,
  ClockCounterClockwise as P_History,
  Lightbulb as P_Lightbulb,
  MedalMilitary as P_Medal,
  Minus as P_Minus,
  Moon as P_Moon,
  PencilSimple as P_Pencil,
  PuzzlePiece as P_Puzzle,
  Repeat as P_Repeat,
  MagnifyingGlass as P_Search,
  GearSix as P_Settings,
  TrendDown as P_TrendingDown,
  TrendUp as P_TrendingUp,
  MagicWand as P_Wand2,
} from "@phosphor-icons/react/dist/ssr";

export type AppIconProps = IconProps;
export type AppIcon = PhosphorIcon;

function bold(Base: PhosphorIcon, name: string): PhosphorIcon {
  const Wrapped = forwardRef<SVGSVGElement, IconProps>(function AppIconImpl(props, ref) {
    return <Base ref={ref} weight="bold" aria-hidden={props["aria-label"] ? undefined : true} {...props} />;
  });
  Wrapped.displayName = name;
  return Wrapped as PhosphorIcon;
}

export const ArrowLeft = bold(PArrowLeft, "ArrowLeft");
export const ArrowRight = bold(PArrowRight, "ArrowRight");
export const BookOpen = bold(PBookOpen, "BookOpen");
export const Camera = bold(PCamera, "Camera");
export const Check = bold(PCheck, "Check");
export const CheckCircle2 = bold(CheckCircle, "CheckCircle2");
export const Delete = bold(Backspace, "Delete");
export const Download = bold(DownloadSimple, "Download");
export const Flame = bold(PFlame, "Flame");
export const HelpCircle = bold(Question, "HelpCircle");
export const House = bold(PHouse, "House");
export const ImageIcon = bold(PImage, "ImageIcon");
export const Images = bold(PImages, "Images");
export const KeyRound = bold(Key, "KeyRound");
export const Layers = bold(Stack, "Layers");
export const LayoutGrid = bold(SquaresFour, "LayoutGrid");
export const Loader2 = bold(CircleNotch, "Loader2");
export const Mic = bold(Microphone, "Mic");
export const Pause = bold(PPause, "Pause");
export const Play = bold(PPlay, "Play");
export const PlayCircle = bold(PPlayCircle, "PlayCircle");
export const RefreshCcw = bold(ArrowsClockwise, "RefreshCcw");
export const RotateCcw = bold(ArrowCounterClockwise, "RotateCcw");
export const Settings2 = bold(SlidersHorizontal, "Settings2");
export const Share = bold(Export, "Share");
export const ShieldCheck = bold(PShieldCheck, "ShieldCheck");
export const SkipForward = bold(PSkipForward, "SkipForward");
export const Sparkles = bold(Sparkle, "Sparkles");
export const Square = bold(PSquare, "Square");
export const Star = bold(PStar, "Star");
export const ThumbsUp = bold(PThumbsUp, "ThumbsUp");
export const Trophy = bold(PTrophy, "Trophy");
export const Type = bold(TextT, "Type");
export const Upload = bold(UploadSimple, "Upload");
export const UserRound = bold(User, "UserRound");
export const Volume2 = bold(SpeakerHigh, "Volume2");
export const Wind = bold(PWind, "Wind");
export const X = bold(PX, "X");
export const AlertCircle = bold(P_AlertCircle, "AlertCircle");
export const AlertTriangle = bold(P_AlertTriangle, "AlertTriangle");
export const Award = bold(P_Award, "Award");
export const CalendarHeart = bold(P_CalendarHeart, "CalendarHeart");
export const ChevronDown = bold(P_ChevronDown, "ChevronDown");
export const ChevronRight = bold(P_ChevronRight, "ChevronRight");
export const Clock = bold(P_Clock, "Clock");
export const Dumbbell = bold(P_Dumbbell, "Dumbbell");
export const Ear = bold(P_Ear, "Ear");
export const Eye = bold(P_Eye, "Eye");
export const GraduationCap = bold(P_GraduationCap, "GraduationCap");
export const Headphones = bold(P_Headphones, "Headphones");
export const History = bold(P_History, "History");
export const Lightbulb = bold(P_Lightbulb, "Lightbulb");
export const Medal = bold(P_Medal, "Medal");
export const Minus = bold(P_Minus, "Minus");
export const Moon = bold(P_Moon, "Moon");
export const Pencil = bold(P_Pencil, "Pencil");
export const Puzzle = bold(P_Puzzle, "Puzzle");
export const Repeat = bold(P_Repeat, "Repeat");
export const Search = bold(P_Search, "Search");
export const Settings = bold(P_Settings, "Settings");
export const TrendingDown = bold(P_TrendingDown, "TrendingDown");
export const TrendingUp = bold(P_TrendingUp, "TrendingUp");
export const Wand2 = bold(P_Wand2, "Wand2");
