import React, { useEffect, useState } from "react";
import {
  X,
  Palette,
  Cpu,
  Sparkles,
  Sliders,
  HelpCircle,
  History,
  Check,
  Coins,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  RotateCcw,
  Zap,
  Activity,
  Download,
  AlertCircle,
  CheckCircle2,
  FileText,
  ChevronDown,
} from "lucide-react";
import {
  AISettings,
  SUPPORTED_GEMINI_MODELS,
  DEFAULT_AI_SETTINGS,
  DEFAULT_QUICK_QUESTIONS,
  FontFamilyType,
  ThemeModeOption,
  BubbleShapeOption,
  ThemeColorOption,
} from "../../types/aiChat";
import { testModelConnectionServer } from "../../lib/cloudFunctions";

interface AIChatSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AISettings;
  onSaveSettings: (newSettings: AISettings, appearance: { messageFontSize: number; chatStyle: "classic" | "soft" | "midnight" | "mint" }) => void | Promise<void>;
  totalConversationsCount?: number;
  totalMessagesCount?: number;
  onExportAllConversations?: () => void;
  onClearAllConversations?: () => void;
  messageFontSize: number;
  chatStyle: "classic" | "soft" | "midnight" | "mint";
  embedded?: boolean;
  selectedSection?: "appearance" | "models" | "customization" | "quick_questions" | "history";
}

type TabType = "appearance" | "models" | "customization" | "quick_questions" | "history" | null;

export default function AIChatSettingsModal({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  totalConversationsCount = 0,
  totalMessagesCount = 0,
  onExportAllConversations,
  onClearAllConversations,
  messageFontSize,
  chatStyle,
  embedded = false,
  selectedSection,
}: AIChatSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("appearance");
  const displayedTab: TabType = selectedSection ?? activeTab;
  const [tempSettings, setTempSettings] = useState<AISettings>({ ...settings });
  const [tempMessageFontSize, setTempMessageFontSize] = useState(messageFontSize);
  const [tempChatStyle, setTempChatStyle] = useState(chatStyle);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setTempSettings({ ...settings });
    setTempMessageFontSize(messageFontSize);
    setTempChatStyle(chatStyle);
  }, [settings, messageFontSize, chatStyle, isOpen]);

  // Quick question edit state
  const [newQuestionText, setNewQuestionText] = useState("");
  const [editingQuestionIdx, setEditingQuestionIdx] = useState<number | null>(null);
  const [editingQuestionText, setEditingQuestionText] = useState("");

  // Model connectivity test state
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    model: string;
    success: boolean;
    latencyMs?: number;
    message?: string;
    error?: string;
  } | null>(null);

  if (!isOpen) return null;

  const hasChanges = JSON.stringify(tempSettings) !== JSON.stringify(settings)
    || tempMessageFontSize !== messageFontSize
    || tempChatStyle !== chatStyle;

  const handleCancel = () => {
    setTempSettings({ ...settings });
    setTempMessageFontSize(messageFontSize);
    setTempChatStyle(chatStyle);
    onClose();
  };

  const handleSave = async () => {
    if (!hasChanges || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveSettings(tempSettings, { messageFontSize: tempMessageFontSize, chatStyle: tempChatStyle });
      if (!embedded) onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async (modelId: string) => {
    setTestingModelId(modelId);
    setTestResult(null);
    try {
      const res = await testModelConnectionServer(modelId);
      setTestResult({
        model: modelId,
        success: res.success,
        latencyMs: res.latencyMs,
        message: res.message,
        error: res.error,
      });
    } catch (e: any) {
      setTestResult({
        model: modelId,
        success: false,
        error: e?.message || "فشل الاتصال بالنموذج.",
      });
    } finally {
      setTestingModelId(null);
    }
  };

  const handleAddQuestion = () => {
    const q = newQuestionText.trim();
    if (!q) return;
    setTempSettings((prev) => ({
      ...prev,
      quickQuestions: [...prev.quickQuestions, q],
    }));
    setNewQuestionText("");
  };

  const handleDeleteQuestion = (idx: number) => {
    setTempSettings((prev) => ({
      ...prev,
      quickQuestions: prev.quickQuestions.filter((_, i) => i !== idx),
    }));
  };

  const handleStartEditQuestion = (idx: number) => {
    setEditingQuestionIdx(idx);
    setEditingQuestionText(tempSettings.quickQuestions[idx] || "");
  };

  const handleSaveEditQuestion = () => {
    if (editingQuestionIdx === null) return;
    const text = editingQuestionText.trim();
    if (!text) return;
    setTempSettings((prev) => {
      const updated = [...prev.quickQuestions];
      updated[editingQuestionIdx] = text;
      return { ...prev, quickQuestions: updated };
    });
    setEditingQuestionIdx(null);
    setEditingQuestionText("");
  };

  const handleResetQuestions = () => {
    setTempSettings((prev) => ({
      ...prev,
      quickQuestions: [...DEFAULT_QUICK_QUESTIONS],
    }));
  };

  const handleApplyPresetInstructions = (presetText: string) => {
    setTempSettings((prev) => ({
      ...prev,
      customInstructions: presetText,
    }));
  };

  return (
    <div className={embedded ? "w-full" : "fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"}>
      <div className={embedded ? "w-full min-w-0 flex flex-col" : "bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"}>
        {!embedded && (
        <div className="px-5 py-4 border-b border-slate-100  flex items-center justify-between bg-slate-50/70 ">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 ">
                إعدادات المساعد الذكي
              </h2>
              <p className="text-xs text-slate-500 ">
                تخصيص النماذج، المظهر، الأسئلة الجاهزة وسجل المحادثات
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600  hover:bg-slate-100  transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        )}

        {/* Tab Body */}
        <div className={embedded ? "flex-1 min-w-0 p-0" : "flex-1 overflow-y-auto p-4 sm:p-6 space-y-6"}>

          {/* 1. APPEARANCE TAB */}
          <details
            open={displayedTab === "appearance"} style={selectedSection ? { display: selectedSection === "appearance" ? undefined : "none" } : undefined}
            className={selectedSection ? "group min-w-0" : "group overflow-hidden rounded-2xl border border-slate-200 bg-white"}
          >
            <summary
              hidden={Boolean(selectedSection)}
              onClick={(event) => {
                event.preventDefault();
                setActiveTab(activeTab === "appearance" ? null : "appearance");
              }}
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors hover:bg-slate-50  [&::-webkit-details-marker]:hidden"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600  "><Palette className="h-4.5 w-4.5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 ">المظهر والخطوط</span>
                  <span className="mt-0.5 block text-xs text-slate-500 ">حجم الخط، نمط المحادثة، الخط العربي والألوان</span>
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${displayedTab === "appearance" ? "rotate-180" : ""}`} />
            </summary>
            {displayedTab === "appearance" && (
              <div className={embedded ? "p-0" : "border-t border-slate-100 p-3 sm:p-5"}>

          {displayedTab === "appearance" && (
            <div className="space-y-5">
              <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/80 to-white p-4 sm:p-5 shadow-xs">
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-slate-900">إعدادات المحادثة</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">اضبط قراءة الرسائل وشكل المحادثة بما يناسبك.</p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block rounded-xl border border-white/80 bg-white/80 p-3.5">
                    <span className="mb-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                      <span>حجم الخط</span>
                      <span className="rounded-lg bg-blue-50 px-2 py-1 tabular-nums text-blue-700">{tempMessageFontSize}px</span>
                    </span>
                    <input aria-label="حجم خط المحادثة" type="range" min="5" max="32" step="1" value={tempMessageFontSize} onChange={(e) => setTempMessageFontSize(Number(e.target.value))} className="w-full accent-blue-600" />
                    <span className="mt-1 flex justify-between text-[10px] text-slate-400"><span>صغير</span><span>كبير</span></span>
                  </label>
                  <label className="block rounded-xl border border-white/80 bg-white/80 p-3.5">
                    <span className="mb-2 block text-xs font-bold text-slate-700">نمط المحادثة</span>
                    <select aria-label="نمط المحادثة" value={tempChatStyle} onChange={(e) => setTempChatStyle(e.target.value as "classic" | "soft" | "midnight" | "mint")} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100">
                      <option value="classic">كلاسيكي</option><option value="soft">بطاقات ناعمة</option><option value="midnight">ليلي</option><option value="mint">أخضر هادئ</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-slate-900">الخط العربي</h3>
                  <p className="mt-1 text-xs text-slate-500">اختر الخط وشاهد شكله قبل تطبيقه.</p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(["Cairo", "Tajawal", "Noto Sans Arabic", "Alexandria"] as FontFamilyType[]).map((font) => {
                    const isSelected = tempSettings.fontFamily === font;
                    return (
                      <button
                        key={font}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setTempSettings((prev) => ({ ...prev, fontFamily: font }))}
                        style={{ fontFamily: font }}
                        className={`flex min-h-20 items-center justify-between gap-2 rounded-xl border px-3 py-3 text-right transition-all ${isSelected ? "border-blue-500 bg-blue-50/70 text-blue-900 ring-2 ring-blue-100" : "border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-white"}`}
                      >
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-bold">{font}</span>
                          <span className="mt-1 block text-xs text-slate-500">دفتر الديون الذكي</span>
                        </span>
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${isSelected ? "bg-blue-600 text-white" : "border border-slate-300 bg-white"}`}>
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-slate-900">الوضع والمظهر</h3>
                  <p className="mt-1 text-xs text-slate-500">اختر الوضع المناسب لواجهة المساعد.</p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "light", label: "نهاري" },
                    { id: "dark", label: "ليلي" },
                    { id: "system", label: "تلقائي" },
                  ].map((mode) => {
                    const isSelected = tempSettings.themeMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setTempSettings((prev) => ({ ...prev, themeMode: mode.id as ThemeModeOption }))}
                        className={`min-h-11 rounded-xl border px-2 py-2 text-xs sm:text-sm font-bold transition-all ${isSelected ? "border-blue-500 bg-blue-50 text-blue-700 shadow-xs" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h4 className="mb-1 text-xs font-bold text-slate-800">اللون الرئيسي لواجهة المساعد</h4>
                  <p className="mb-3 text-[11px] text-slate-500">لون التمييز المستخدم في أزرار وبطاقات المساعد.</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      { id: "blue", name: "أزرق قياسي", bg: "bg-blue-600" },
                      { id: "indigo", name: "نيلي داكن", bg: "bg-indigo-600" },
                      { id: "emerald", name: "زمردي هادئ", bg: "bg-emerald-600" },
                      { id: "purple", name: "بنفسجي ملكي", bg: "bg-purple-600" },
                      { id: "amber", name: "كهرماني دافئ", bg: "bg-amber-600" },
                      { id: "slate", name: "رصاصي فاخر", bg: "bg-slate-800" },
                    ].map((clr) => {
                      const isSelected = tempSettings.themeColor === clr.id;
                      return (
                        <button
                          key={clr.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setTempSettings((prev) => ({ ...prev, themeColor: clr.id as ThemeColorOption }))}
                          className={`flex min-h-10 items-center gap-2 rounded-xl border px-2.5 py-2 text-right transition-all ${isSelected ? "border-blue-400 bg-blue-50/70 ring-2 ring-blue-100" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}
                        >
                          <span className={`h-5 w-5 shrink-0 rounded-full ${clr.bg} ring-2 ring-white shadow-sm`} />
                          <span className="min-w-0 flex-1 text-xs font-medium text-slate-700">{clr.name}</span>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-slate-900">شكل فقاعات المحادثة</h3>
                  <p className="mt-1 text-xs text-slate-500">اختر درجة استدارة بطاقات الرسائل.</p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: "rounded-3xl", label: "مستديرة جداً", size: "3xl" },
                    { id: "rounded-2xl", label: "ناعمة معتدلة", size: "2xl" },
                    { id: "rounded-xl", label: "كلاسيكية", size: "xl" },
                    { id: "rounded-lg", label: "حادة مدمجة", size: "lg" },
                  ].map((shape) => {
                    const isSelected = tempSettings.bubbleShape === shape.id;
                    return (
                      <button
                        key={shape.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setTempSettings((prev) => ({ ...prev, bubbleShape: shape.id as BubbleShapeOption }))}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-3 text-right transition-all ${isSelected ? "border-blue-500 bg-blue-50/70 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"}`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className={`h-7 w-12 shrink-0 border-2 bg-blue-50 ${shape.id} ${isSelected ? "border-blue-500" : "border-slate-300"}`} />
                          <span className="min-w-0">
                            <span className="block text-xs font-bold">{shape.label}</span>
                            <span className="mt-0.5 block text-[10px] opacity-70">({shape.size})</span>
                          </span>
                        </span>
                        {isSelected && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}


              </div>
            )}
          </details>
          {/* 2. MODELS TAB */}
          <details
            open={displayedTab === "models"} style={selectedSection ? { display: selectedSection === "models" ? undefined : "none" } : undefined}
            className={selectedSection ? "group min-w-0" : "group overflow-hidden rounded-2xl border border-slate-200 bg-white"}
          >
            <summary
              hidden={Boolean(selectedSection)}
              onClick={(event) => {
                event.preventDefault();
                setActiveTab(activeTab === "models" ? null : "models");
              }}
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors hover:bg-slate-50  [&::-webkit-details-marker]:hidden"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600  "><Cpu className="h-4.5 w-4.5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 ">نماذج Gemini</span>
                  <span className="mt-0.5 block text-xs text-slate-500 ">اختيار النموذج وإعدادات الاستجابة واختبار الاتصال</span>
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${displayedTab === "models" ? "rotate-180" : ""}`} />
            </summary>
            {displayedTab === "models" && (
              <div className={embedded ? "p-0" : "border-t border-slate-100 p-3 sm:p-5"}>

          {displayedTab === "models" && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 shadow-xs"><Sparkles className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-blue-950">اختر نموذج الذكاء الاصطناعي</h3>
                  <p className="mt-1 text-xs leading-5 text-blue-900/80">النموذج المحدد يعالج استفسارات المساعد. قارن السرعة والقدرات ثم اختبر الاتصال قبل الحفظ.</p>
                </div>
              </div>

              <div className="space-y-3">
                {SUPPORTED_GEMINI_MODELS.map((model) => {
                  const isSelected = tempSettings.selectedModel === model.id;
                  const isTesting = testingModelId === model.id;
                  return (
                    <article
                      key={model.id}
                      aria-label={model.name}
                      className={`rounded-2xl border p-4 sm:p-5 transition-all ${isSelected ? "border-blue-500 bg-blue-50/40 shadow-sm ring-2 ring-blue-100" : "border-slate-200 bg-white shadow-xs hover:border-slate-300"}`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <label htmlFor={`model-${model.id}`} className="flex min-w-0 cursor-pointer items-start gap-3">
                          <input
                            type="radio"
                            id={`model-${model.id}`}
                            name="gemini_model"
                            checked={isSelected}
                            onChange={() => setTempSettings((prev) => ({ ...prev, selectedModel: model.id }))}
                            className="mt-1 h-4 w-4 shrink-0 accent-blue-600"
                          />
                          <span className="min-w-0">
                            <span className="block text-base font-bold text-slate-900">{model.name}</span>
                            <span className="mt-1 block break-all font-mono text-[11px] text-slate-500">{model.id}</span>
                          </span>
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          {model.isRecommended && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">موصى به</span>
                          )}
                          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">{model.tag}</span>
                        </div>
                      </div>

                      <p className="mt-3 text-xs leading-6 text-slate-600">{model.description}</p>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {[
                          { label: "السرعة", value: model.speed, icon: Zap },
                          { label: "الذكاء", value: model.intelligence, icon: Sparkles },
                          { label: "التكلفة", value: model.costTier, icon: Coins },
                        ].map(({ label, value, icon: MetricIcon }) => (
                          <div key={label} className="flex min-w-[108px] flex-1 items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-2">
                            <MetricIcon className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                            <span className="min-w-0">
                              <span className="block text-[10px] text-slate-400">{label}</span>
                              <span className="block text-[11px] font-semibold text-slate-700">{value}</span>
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <h4 className="mb-2 text-[11px] font-bold text-slate-500">القدرات</h4>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {model.capabilities.map((capability, index) => (
                            <div key={`${model.id}-capability-${index}`} className="flex items-start gap-2 text-xs text-slate-600">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                              <span>{capability}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleTestConnection(model.id)}
                            disabled={isTesting}
                            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 transition hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <Activity className={`h-4 w-4 ${isTesting ? "animate-spin text-blue-600" : "text-blue-500"}`} />
                            <span>{isTesting ? "جاري فحص الاتصال..." : "فحص الاتصال"}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {testResult && (
                <div className={`flex items-start gap-2.5 rounded-2xl border p-4 text-xs sm:text-sm animate-in fade-in duration-200 ${testResult.success ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
                  {testResult.success ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{testResult.success ? `الاتصال بنموذج ${testResult.model} تم بنجاح!` : `تعذر الاتصال بنموذج ${testResult.model}`}</div>
                    <div className="mt-1 text-xs leading-5 opacity-85">{testResult.success ? `زمن الاستجابة: ${testResult.latencyMs}ms — النموذج جاهز للعمل.` : testResult.error}</div>
                  </div>
                </div>
              )}
            </div>
          )}


              </div>
            )}
          </details>
          {/* 3. CUSTOMIZATION TAB */}
          <details
            open={displayedTab === "customization"} style={selectedSection ? { display: selectedSection === "customization" ? undefined : "none" } : undefined}
            className={selectedSection ? "group min-w-0" : "group overflow-hidden rounded-2xl border border-slate-200 bg-white"}
          >
            <summary
              hidden={Boolean(selectedSection)}
              onClick={(event) => {
                event.preventDefault();
                setActiveTab(activeTab === "customization" ? null : "customization");
              }}
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors hover:bg-slate-50  [&::-webkit-details-marker]:hidden"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600  "><Sparkles className="h-4.5 w-4.5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 ">التخصيص والتعليمات</span>
                  <span className="mt-0.5 block text-xs text-slate-500 ">تعليمات المساعد والتخصيصات الخاصة بك</span>
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${displayedTab === "customization" ? "rotate-180" : ""}`} />
            </summary>
            {displayedTab === "customization" && (
              <div className={embedded ? "p-0" : "border-t border-slate-100 p-3 sm:p-5"}>

          {displayedTab === "customization" && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-slate-800  mb-1.5">
                  تعليمات وتوجيهات المساعد الخاصة (System Instructions)
                </label>
                <p className="text-xs text-slate-500  mb-3">
                  تحدد هذه التعليمات أسلوب الرد، اللهجة، وطريقة تنظيم البيانات المحاسبية حسب ما تفضله في محلك أو شركتك.
                </p>

                <textarea
                  value={tempSettings.customInstructions}
                  onChange={(e) => setTempSettings((prev) => ({ ...prev, customInstructions: e.target.value }))}
                  rows={5}
                  placeholder="اكتب هنا التوجيهات التي تريد من المساعد الالتزام بها..."
                  className="w-full p-3 text-sm rounded-2xl border border-slate-200  bg-slate-50  text-slate-900  focus:outline-hidden focus:ring-2 focus:ring-blue-500 leading-relaxed"
                />
              </div>

              {/* Quick Presets */}
              <div>
                <label className="block text-xs font-bold text-slate-700  mb-2">
                  نماذج وقوالب جاهزة للتعليمات:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      label: "🎯 محاسب صارم في التحصيل",
                      prompt: "ركز دائماً على المبالغ المتبقية والعملاء المتأخرين، واقترح أولويات التحصيل العاجلة بحزم ودقة.",
                    },
                    {
                      label: "🤝 مستشار مالي ودود وتفصيلي",
                      prompt: "قدم نصائح مالية داعمة، واذكر تاريخ كل دفعة بتفصيل، واقترح خطط تسوية للمدينين بأسلوب مهذب.",
                    },
                    {
                      label: "⚡ موجز ومباشر جداً",
                      prompt: "أجب بأقصر شكل ممكن: اذكر الأرقام الصافية مباشرة دون مقدمات أو إطالة كلامية.",
                    },
                  ].map((preset, pIdx) => (
                    <button
                      key={pIdx}
                      type="button"
                      onClick={() => handleApplyPresetInstructions(preset.prompt)}
                      className="p-3 text-right rounded-xl border border-slate-200  hover:border-blue-400 bg-white  text-xs text-slate-800  transition-all hover:shadow-xs"
                    >
                      <div className="font-bold text-blue-600  mb-1">{preset.label}</div>
                      <div className="text-slate-500  line-clamp-2">{preset.prompt}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setTempSettings((prev) => ({ ...prev, customInstructions: DEFAULT_AI_SETTINGS.customInstructions }))}
                  className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 "
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة التعليمات الافتراضية</span>
                </button>
              </div>
            </div>
          )}


              </div>
            )}
          </details>
          {/* 4. QUICK QUESTIONS TAB */}
          <details
            open={displayedTab === "quick_questions"} style={selectedSection ? { display: selectedSection === "quick_questions" ? undefined : "none" } : undefined}
            className={selectedSection ? "group min-w-0" : "group overflow-hidden rounded-2xl border border-slate-200 bg-white"}
          >
            <summary
              hidden={Boolean(selectedSection)}
              onClick={(event) => {
                event.preventDefault();
                setActiveTab(activeTab === "quick_questions" ? null : "quick_questions");
              }}
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors hover:bg-slate-50  [&::-webkit-details-marker]:hidden"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600  "><HelpCircle className="h-4.5 w-4.5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 ">الأسئلة الجاهزة</span>
                  <span className="mt-0.5 block text-xs text-slate-500 ">إدارة الأسئلة السريعة التي تظهر في المحادثة</span>
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${displayedTab === "quick_questions" ? "rotate-180" : ""}`} />
            </summary>
            {displayedTab === "quick_questions" && (
              <div className={embedded ? "p-0" : "border-t border-slate-100 p-3 sm:p-5"}>

          {displayedTab === "quick_questions" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 ">
                    الأسئلة السريعة والمقترحة
                  </h3>
                  <p className="text-xs text-slate-500 ">
                    تظهر هذه الأسئلة كأزرار سريعة فوق شريط الكتابة لتسهيل الاستفسار بضغطة واحدة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetQuestions}
                  className="flex items-center gap-1 text-xs text-blue-600  hover:underline"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الافتراضية</span>
                </button>
              </div>

              {/* Add New Question */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddQuestion()}
                  placeholder="أضف سؤالاً سريعاً جديداً... (مثال: ما ديون هذا الأسبوع؟)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200  bg-slate-50  text-sm text-slate-900  focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  disabled={!newQuestionText.trim()}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center gap-1 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة</span>
                </button>
              </div>

              {/* Questions List */}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {tempSettings.quickQuestions.map((q, idx) => {
                  const isEditing = editingQuestionIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-slate-200  bg-white  flex items-center justify-between gap-3"
                    >
                      {isEditing ? (
                        <div className="flex-1 flex items-center gap-2">
                          <input
                            type="text"
                            value={editingQuestionText}
                            onChange={(e) => setEditingQuestionText(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && handleSaveEditQuestion()}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-blue-400 bg-blue-50/50  text-sm text-slate-900 "
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={handleSaveEditQuestion}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingQuestionIdx(null)}
                            className="p-1.5 rounded-lg bg-slate-200  text-slate-700  text-xs"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-slate-100  text-slate-500 text-xs font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-sm text-slate-800  truncate font-medium">
                              {q}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditQuestion(idx)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100  transition-colors"
                              title="تعديل السؤال"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(idx)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100  transition-colors"
                              title="حذف السؤال"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}


              </div>
            )}
          </details>
          {/* 5. HISTORY TAB */}
          <details
            open={displayedTab === "history"} style={selectedSection ? { display: selectedSection === "history" ? undefined : "none" } : undefined}
            className={selectedSection ? "group min-w-0" : "group overflow-hidden rounded-2xl border border-slate-200 bg-white"}
          >
            <summary
              hidden={Boolean(selectedSection)}
              onClick={(event) => {
                event.preventDefault();
                setActiveTab(activeTab === "history" ? null : "history");
              }}
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors hover:bg-slate-50  [&::-webkit-details-marker]:hidden"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600  "><History className="h-4.5 w-4.5" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900 ">سجل المحادثات</span>
                  <span className="mt-0.5 block text-xs text-slate-500 ">إحصائيات المحادثات وتصديرها أو مسحها</span>
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${displayedTab === "history" ? "rotate-180" : ""}`} />
            </summary>
            {displayedTab === "history" && (
              <div className={embedded ? "p-0" : "border-t border-slate-100 p-3 sm:p-5"}>

          {displayedTab === "history" && (
            <div className="space-y-6">
              {/* Statistics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-blue-50/70  border border-blue-200 ">
                  <div className="text-xs text-blue-700  font-bold mb-1">
                    إجمالي المحادثات المخزنة
                  </div>
                  <div className="text-2xl font-black text-blue-900 ">
                    {totalConversationsCount} محادثة
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50/70  border border-indigo-200 ">
                  <div className="text-xs text-indigo-700  font-bold mb-1">
                    إجمالي الرسائل والاستفسارات
                  </div>
                  <div className="text-2xl font-black text-indigo-900 ">
                    {totalMessagesCount} رسالة
                  </div>
                </div>
              </div>

              {/* Data actions */}
              <div className="space-y-3">
                {onExportAllConversations && (
                  <button
                    type="button"
                    onClick={onExportAllConversations}
                    className="w-full p-3.5 rounded-2xl border border-slate-200  bg-white  hover:bg-slate-50  flex items-center justify-between transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <Download className="w-5 h-5 text-blue-600" />
                      <div className="text-right">
                        <div className="text-sm font-bold text-slate-900 ">
                          تصدير سجل المحادثات كملف JSON
                        </div>
                        <div className="text-xs text-slate-500">
                          حفظ نسخة احتياطية من جميع محادثاتك على جهازك
                        </div>
                      </div>
                    </div>
                  </button>
                )}

                {onClearAllConversations && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("هل أنت متأكد من رغبتك في حذف جميع المحادثات المخزنة؟ لا يمكن التراجع عن هذا الإجراء.")) {
                        onClearAllConversations();
                      }
                    }}
                    className="w-full p-3.5 rounded-2xl border border-red-200  bg-red-50/50  hover:bg-red-100/50 flex items-center justify-between transition-all text-red-700 "
                  >
                    <div className="flex items-center gap-3">
                      <Trash2 className="w-5 h-5 text-red-600" />
                      <div className="text-right">
                        <div className="text-sm font-bold">
                          مسح جميع المحادثات نهائياً
                        </div>
                        <div className="text-xs opacity-75">
                          إفراغ سجل الذكاء الاصطناعي وبدء سجل جديد
                        </div>
                      </div>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}
              </div>
            )}
          </details>

        </div>

        {/* Modal Footer */}
        <div className={embedded ? "mt-4 flex items-center justify-between gap-3 border-t border-slate-100 py-4" : "px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between"}>
          <div className="text-xs text-slate-500 ">
            النموذج النشط: <strong className="text-blue-600 ">{tempSettings.selectedModel}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={!hasChanges || isSaving}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${hasChanges && !isSaving ? "text-slate-600 hover:bg-slate-200/60" : "text-slate-400 opacity-40 cursor-not-allowed"}`}
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!hasChanges || isSaving}
              className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 ${hasChanges && !isSaving ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs hover:shadow-md cursor-pointer" : "bg-transparent text-slate-400 opacity-40 shadow-none cursor-not-allowed"}`}
            >
              <Check className="w-4 h-4" />
              <span>حفظ وتطبيق</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
