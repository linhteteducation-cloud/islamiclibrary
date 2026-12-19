import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  addQuestionToGoogleForm,
  createGoogleForm,
  CreateFormQuestionDraft,
  deleteGoogleFormItem,
  extractGoogleFormId,
  FormQuestionKind,
  FormsApiError,
  getGoogleForm,
  GoogleFormItem,
  GoogleFormResource,
  GoogleFormResponseItem,
  GoogleFormSummary,
  listGoogleFormResponses,
  listUserGoogleForms,
  trashGoogleFormInDrive,
  updateGoogleFormInfo,
} from '../lib/googleForms';

interface GoogleFormsAdminTabProps {
  accessToken: string | null;
  isConnectingAuth: boolean;
  onConnectWorkspace: () => void | Promise<void>;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

type PendingFormMutation =
  | {
      kind: 'updateInfo';
      formId: string;
      formTitle: string;
      nextTitle: string;
      nextDescription: string;
    }
  | {
      kind: 'addQuestion';
      formId: string;
      formTitle: string;
      question: CreateFormQuestionDraft;
      insertIndex: number;
    }
  | {
      kind: 'deleteItem';
      formId: string;
      formTitle: string;
      itemIndex: number;
      itemTitle: string;
    }
  | {
      kind: 'trashForm';
      formId: string;
      formTitle: string;
    };

const FORM_PRESETS: Array<{
  id: string;
  label: string;
  title: string;
  description: string;
  questions: CreateFormQuestionDraft[];
}> = [
  {
    id: 'book-request',
    label: 'စာအုပ်တောင်းဆိုလွှာ',
    title: 'Myanmar Muslim Library — စာအုပ်အသစ် တောင်းဆိုလွှာ',
    description:
      'စာကြည့်တိုက်တွင် ထပ်မံတင်ပေးစေလိုသော အစ္စလာမ့်စာအုပ်များနှင့် စာစောင်များကို ဤပုံစံမှတစ်ဆင့် တောင်းဆိုနိုင်ပါသည်။',
    questions: [
      {title: 'သင့်အမည်', kind: 'TEXT', required: true},
      {
        title: 'တောင်းဆိုလိုသော စာအုပ်အမည် / စာရေးဆရာ',
        kind: 'TEXT',
        required: true,
      },
      {
        title: 'အမျိုးအစား ရွေးချယ်ပါ',
        kind: 'RADIO',
        required: false,
        options: [
          'ကုရ်အာန်နှင့် သဖ်စီးရ်',
          'ဟဒီးစ်တော်များ',
          'ရှရီအသ်တရားဥပဒေ',
          'ဒိုအာနှင့် အအ်မာလ်များ',
          'အခြား',
        ],
      },
      {title: 'ထပ်မံဖြည့်စွက်ပြောကြားလိုသည်များ', kind: 'PARAGRAPH', required: false},
    ],
  },
  {
    id: 'reader-feedback',
    label: 'စာဖတ်သူ အကြံပြုချက်',
    title: 'Myanmar Muslim Library — စာဖတ်သူ အကြံပြုချက် စစ်တမ်း',
    description:
      'စာကြည့်တိုက် ဝန်ဆောင်မှုနှင့် PDF စာအုပ်ဖတ်ရှုမှု အဆင်ပြေစေရန် အကြံပြုချက်များ ပေးပို့နိုင်ပါသည်။',
    questions: [
      {title: 'အမည် (သို့) ဆက်သွယ်ရန်', kind: 'TEXT', required: false},
      {
        title: 'စာကြည့်တိုက် အသုံးပြုရသည်မှာ အဆင်ပြေပါသလား',
        kind: 'RADIO',
        required: true,
        options: ['အလွန်ကောင်းမွန်ပါသည်', 'ကောင်းမွန်ပါသည်', 'ပြင်ဆင်ရန်လိုအပ်ပါသည်'],
      },
      {title: 'အကြံပြုလိုသော အချက်များ', kind: 'PARAGRAPH', required: true},
    ],
  },
];

function formatQuestionTypeLabel(item: GoogleFormItem): string {
  const q = item.questionItem?.question;
  if (!q) return 'အကြောင်းအရာ';
  if (q.textQuestion) {
    return q.textQuestion.paragraph ? 'စာပိုဒ် (Paragraph)' : 'စာတို (Short Answer)';
  }
  if (q.choiceQuestion) {
    if (q.choiceQuestion.type === 'CHECKBOX') return 'Checkbox';
    if (q.choiceQuestion.type === 'DROP_DOWN') return 'Dropdown';
    return 'Multiple Choice';
  }
  return 'မေးခွန်း';
}

export function GoogleFormsAdminTab({
  accessToken,
  isConnectingAuth,
  onConnectWorkspace,
  onNotice,
}: GoogleFormsAdminTabProps) {
  const [formsList, setFormsList] = useState<GoogleFormSummary[]>([]);
  const [isLoadingForms, setIsLoadingForms] = useState(false);
  const [formSearch, setFormSearch] = useState('');
  const [manualFormInput, setManualFormInput] = useState('');

  const [selectedForm, setSelectedForm] = useState<GoogleFormResource | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [inspectorSubTab, setInspectorSubTab] = useState<'questions' | 'responses'>(
    'questions',
  );

  const [responses, setResponses] = useState<GoogleFormResponseItem[]>([]);
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);

  const [apiErrorBanner, setApiErrorBanner] = useState<{
    message: string;
    activationUrl?: string;
    needsReconnect?: boolean;
  } | null>(null);

  // Create form builder state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newFormTitle, setNewFormTitle] = useState('');
  const [newFormDesc, setNewFormDesc] = useState('');
  const [newFormQuestions, setNewFormQuestions] = useState<CreateFormQuestionDraft[]>([
    {title: 'အမည်', kind: 'TEXT', required: true},
  ]);
  const [isCreatingForm, setIsCreatingForm] = useState(false);

  // Edit existing form metadata state
  const [editFormTitle, setEditFormTitle] = useState('');
  const [editFormDesc, setEditFormDesc] = useState('');

  // Add single question to selected form state
  const [addQTitle, setAddQTitle] = useState('');
  const [addQKind, setAddQKind] = useState<FormQuestionKind>('TEXT');
  const [addQRequired, setAddQRequired] = useState(false);
  const [addQOptionsText, setAddQOptionsText] = useState('ရွေးချယ်စရာ ၁, ရွေးချယ်စရာ ၂');

  // Confirmation modal for destructive / mutating API operations
  const [pendingMutation, setPendingMutation] = useState<PendingFormMutation | null>(
    null,
  );
  const [isApplyingMutation, setIsApplyingMutation] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof FormsApiError) {
        setApiErrorBanner({
          message: err.message,
          activationUrl: err.activationUrl,
          needsReconnect: err.isUnauthorized,
        });
        onNotice('error', err.message);
        return;
      }
      const msg = err instanceof Error ? err.message : fallback;
      setApiErrorBanner({message: msg});
      onNotice('error', msg);
    },
    [onNotice],
  );

  const loadFormsList = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingForms(true);
    setApiErrorBanner(null);
    try {
      const files = await listUserGoogleForms(accessToken);
      setFormsList(files);
    } catch (err) {
      handleApiError(err, 'Google Forms စာရင်း ရယူ၍ မရပါ။');
    } finally {
      setIsLoadingForms(false);
    }
  }, [accessToken, handleApiError]);

  const loadFormDetailsAndResponses = useCallback(
    async (formId: string) => {
      if (!accessToken) return;
      setIsLoadingDetail(true);
      setIsLoadingResponses(true);
      setApiErrorBanner(null);
      try {
        const [formData, responseData] = await Promise.all([
          getGoogleForm(accessToken, formId),
          listGoogleFormResponses(accessToken, formId),
        ]);
        setSelectedForm(formData);
        setEditFormTitle(formData.info?.title || '');
        setEditFormDesc(formData.info?.description || '');
        setResponses(responseData);
      } catch (err) {
        handleApiError(err, 'Google Form အချက်အလက် ဖတ်ရှု၍ မရပါ။');
      } finally {
        setIsLoadingDetail(false);
        setIsLoadingResponses(false);
      }
    },
    [accessToken, handleApiError],
  );

  useEffect(() => {
    if (accessToken) {
      void loadFormsList();
    } else {
      setFormsList([]);
      setSelectedForm(null);
      setResponses([]);
    }
  }, [accessToken, loadFormsList]);

  const filteredForms = useMemo(() => {
    const q = formSearch.trim().toLowerCase();
    if (!q) return formsList;
    return formsList.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || f.id.toLowerCase().includes(q),
    );
  }, [formsList, formSearch]);

  const questionTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of selectedForm?.items || []) {
      const qId = item.questionItem?.question?.questionId;
      if (qId) {
        map.set(qId, item.title || 'မေးခွန်း');
      }
      for (const row of item.questionGroupItem?.questions || []) {
        if (row.questionId) {
          map.set(
            row.questionId,
            `${item.title || 'မေးခွန်း'} — ${row.rowQuestion?.title || ''}`,
          );
        }
      }
    }
    return map;
  }, [selectedForm]);

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotice('error', 'Clipboard သို့ ကူးယူ၍ မရပါ။');
    }
  };

  const handleOpenByManualUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    try {
      const id = extractGoogleFormId(manualFormInput);
      await loadFormDetailsAndResponses(id);
      setManualFormInput('');
    } catch (err) {
      onNotice(
        'error',
        err instanceof Error ? err.message : 'Google Form ID မမှန်ကန်ပါ။',
      );
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = FORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setNewFormTitle(preset.title);
    setNewFormDesc(preset.description);
    setNewFormQuestions(preset.questions.map((q) => ({...q, options: q.options ? [...q.options] : undefined})));
  };

  const handleCreateNewForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!newFormTitle.trim()) {
      onNotice('error', 'Google Form ခေါင်းစဉ် ထည့်သွင်းပါ။');
      return;
    }

    setIsCreatingForm(true);
    setApiErrorBanner(null);
    try {
      const created = await createGoogleForm(accessToken, {
        title: newFormTitle,
        description: newFormDesc,
        questions: newFormQuestions,
      });
      setSelectedForm(created);
      setEditFormTitle(created.info?.title || '');
      setEditFormDesc(created.info?.description || '');
      setResponses([]);
      setShowCreateForm(false);
      setNewFormTitle('');
      setNewFormDesc('');
      onNotice(
        'success',
        `Google Form "${created.info?.title || 'အသစ်'}" ကို အောင်မြင်စွာ ဖန်တီးပြီးပါပြီ။`,
      );
      await loadFormsList();
    } catch (err) {
      handleApiError(err, 'Google Form ဖန်တီးရာတွင် အမှားဖြစ်ပေါ်ပါသည်။');
    } finally {
      setIsCreatingForm(false);
    }
  };

  const executeConfirmedMutation = async () => {
    if (!accessToken || !pendingMutation) return;
    setIsApplyingMutation(true);
    setApiErrorBanner(null);
    try {
      if (pendingMutation.kind === 'updateInfo') {
        const updated = await updateGoogleFormInfo(
          accessToken,
          pendingMutation.formId,
          {
            title: pendingMutation.nextTitle,
            description: pendingMutation.nextDescription,
          },
        );
        setSelectedForm(updated);
        setEditFormTitle(updated.info?.title || '');
        setEditFormDesc(updated.info?.description || '');
        onNotice('success', 'Google Form ခေါင်းစဉ်နှင့် ဖော်ပြချက်ကို ပြင်ဆင်ပြီးပါပြီ။');
        await loadFormsList();
      } else if (pendingMutation.kind === 'addQuestion') {
        const updated = await addQuestionToGoogleForm(
          accessToken,
          pendingMutation.formId,
          pendingMutation.question,
          pendingMutation.insertIndex,
        );
        setSelectedForm(updated);
        setAddQTitle('');
        setAddQRequired(false);
        onNotice('success', 'မေးခွန်းအသစ်ကို Google Form ထဲသို့ ထည့်သွင်းပြီးပါပြီ။');
      } else if (pendingMutation.kind === 'deleteItem') {
        const updated = await deleteGoogleFormItem(
          accessToken,
          pendingMutation.formId,
          pendingMutation.itemIndex,
        );
        setSelectedForm(updated);
        onNotice('success', `"${pendingMutation.itemTitle}" မေးခွန်းကို ဖျက်လိုက်ပါပြီ။`);
      } else if (pendingMutation.kind === 'trashForm') {
        await trashGoogleFormInDrive(accessToken, pendingMutation.formId);
        if (selectedForm?.formId === pendingMutation.formId) {
          setSelectedForm(null);
          setResponses([]);
        }
        onNotice(
          'success',
          `"${pendingMutation.formTitle}" ကို Google Drive Trash ထဲသို့ ရွှေ့ပြီးပါပြီ။`,
        );
        await loadFormsList();
      }
      setPendingMutation(null);
    } catch (err) {
      handleApiError(err, 'Google Form ပြင်ဆင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။');
    } finally {
      setIsApplyingMutation(false);
    }
  };

  const handleExportResponsesCsv = () => {
    if (!selectedForm || responses.length === 0) return;
    const questionIds = Array.from(questionTitleById.keys());
    const headers = [
      'Response ID',
      'Submitted Time',
      'Respondent Email',
      ...questionIds.map((id) => questionTitleById.get(id) || id),
    ];

    const escapeCsv = (val: string) =>
      `"${val.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

    const rows = responses.map((resp) => {
      const cells = [
        resp.responseId,
        resp.lastSubmittedTime || resp.createTime || '',
        resp.respondentEmail || '',
        ...questionIds.map((qId) => {
          const ans = resp.answers?.[qId]?.textAnswers?.answers || [];
          return ans.map((a) => a.value || '').join('; ');
        }),
      ];
      return cells.map(escapeCsv).join(',');
    });

    const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(selectedForm.info?.title || 'google-form-responses')
      .replace(/[^\w\u1000-\u109F-]+/g, '_')
      .slice(0, 60)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!accessToken) {
    return (
      <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-2xl p-6 sm:p-10 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#EFF3FA] dark:bg-[#131E36] text-[#1E3A8A] dark:text-[#60A5FA] flex items-center justify-center mx-auto">
          <ClipboardList className="w-6 h-6" />
        </div>
        <div className="max-w-lg mx-auto space-y-2">
          <h2 className="text-lg font-bold text-[#131B2E] dark:text-[#F1F5F9]">
            Google Forms နှင့် ချိတ်ဆက်အသုံးပြုရန်
          </h2>
          <p className="text-sm text-[#525E75] dark:text-[#94A3B8] leading-relaxed">
            သင်၏ Google အကောင့်ဖြင့် ချိတ်ဆက်ခွင့်ပြုပြီးပါက Google Forms အသစ်များ
            ဖန်တီးခြင်း၊ ရှိပြီးသား Form မေးခွန်းများ ပြင်ဆင်ခြင်းနှင့်
            ဖြေဆိုချက်များ (Responses) ကို Admin Panel ထဲမှ တိုက်ရိုက်ကြည့်ရှုနိုင်ပါသည်။
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onConnectWorkspace()}
          disabled={isConnectingAuth}
          className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-lg border border-[#DADCE0] dark:border-[#2A3B5E] bg-white dark:bg-[#131E36] hover:bg-[#F8F9FA] dark:hover:bg-[#1B2A4A] text-[#3C4043] dark:text-[#F1F5F9] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          <span>
            {isConnectingAuth
              ? 'Google နှင့် ချိတ်ဆက်နေပါသည်...'
              : 'Sign in with Google (Forms & Drive)'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {apiErrorBanner && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/60 text-sm text-red-800 dark:text-red-300 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <span className="leading-relaxed">{apiErrorBanner.message}</span>
            <button
              type="button"
              onClick={() => setApiErrorBanner(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              ပိတ်ရန်
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {apiErrorBanner.activationUrl && (
              <a
                href={apiErrorBanner.activationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Google Forms API ဖွင့်ရန်</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {apiErrorBanner.needsReconnect && (
              <button
                type="button"
                onClick={() => void onConnectWorkspace()}
                disabled={isConnectingAuth}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#131E36] border border-red-300 dark:border-red-800 text-xs font-semibold"
              >
                Google နှင့် ပြန်လည်ချိတ်ဆက်ရန်
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
            Google Forms စီမံခန့်ခွဲမှုနှင့် ဖြေဆိုချက်များ (Responses)
          </h2>
          <p className="text-xs text-[#525E75] dark:text-[#94A3B8] mt-0.5">
            စာအုပ်တောင်းဆိုလွှာ၊ စာဖတ်သူစစ်တမ်းနှင့် Google Forms များကို တိုက်ရိုက်ဖန်တီး ကြည့်ရှုနိုင်ပါသည်။
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B] dark:hover:bg-[#3B82F6] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{showCreateForm ? 'ဖန်တီးမှုပိတ်ရန်' : 'Google Form အသစ်ဖန်တီးရန်'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadFormsList()}
            disabled={isLoadingForms}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] bg-white dark:bg-[#131E36] text-xs font-semibold text-[#131B2E] dark:text-[#E2E8F0] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingForms ? 'animate-spin' : ''}`} />
            <span>စာရင်းပြန်စစ်ရန်</span>
          </button>
        </div>
      </div>

      {/* Create New Form Panel */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateNewForm}
          className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-3">
            <h3 className="text-sm font-bold text-[#131B2E] dark:text-[#F1F5F9]">
              Google Form အသစ် ဖန်တီးရန်
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {FORM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.id)}
                  className="px-3 py-1.5 rounded-lg bg-[#EFF3FA] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] text-[11px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center gap-1 hover:opacity-90"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>နမူနာ: {preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                Form ခေါင်းစဉ် *
              </label>
              <input
                type="text"
                required
                value={newFormTitle}
                onChange={(e) => setNewFormTitle(e.target.value)}
                placeholder="ဥပမာ - စာအုပ်အသစ် တောင်းဆိုလွှာ"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                Form ဖော်ပြချက်
              </label>
              <input
                type="text"
                value={newFormDesc}
                onChange={(e) => setNewFormDesc(e.target.value)}
                placeholder="စာဖတ်သူများအတွက် ရှင်းလင်းချက်..."
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#334155] dark:text-[#CBD5E1]">
                ထည့်သွင်းမည့် မေးခွန်းများ ({newFormQuestions.length})
              </p>
              <button
                type="button"
                onClick={() =>
                  setNewFormQuestions((prev) => [
                    ...prev,
                    {title: '', kind: 'TEXT', required: false},
                  ])
                }
                className="px-3 py-1.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>မေးခွန်းထည့်ရန်</span>
              </button>
            </div>

            {newFormQuestions.map((q, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-lg border border-[#E2E6EE] dark:border-[#1E2C4A] bg-[#F8FAFC] dark:bg-[#131E36]/60 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <input
                    type="text"
                    value={q.title}
                    onChange={(e) =>
                      setNewFormQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? {...item, title: e.target.value} : item,
                        ),
                      )
                    }
                    placeholder={`မေးခွန်း (${idx + 1})`}
                    className="sm:col-span-6 min-h-[38px] px-3 py-1.5 text-xs bg-white dark:bg-[#0D1526] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                  />
                  <select
                    value={q.kind}
                    onChange={(e) =>
                      setNewFormQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                kind: e.target.value as FormQuestionKind,
                                options:
                                  e.target.value === 'RADIO' ||
                                  e.target.value === 'CHECKBOX'
                                    ? item.options || ['ရွေးချယ်စရာ ၁', 'ရွေးချယ်စရာ ၂']
                                    : undefined,
                              }
                            : item,
                        ),
                      )
                    }
                    className="sm:col-span-3 min-h-[38px] px-2.5 py-1.5 text-xs bg-white dark:bg-[#0D1526] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                  >
                    <option value="TEXT">စာတို (Short Answer)</option>
                    <option value="PARAGRAPH">စာပိုဒ် (Paragraph)</option>
                    <option value="RADIO">Multiple Choice</option>
                    <option value="CHECKBOX">Checkbox</option>
                  </select>
                  <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={Boolean(q.required)}
                      onChange={(e) =>
                        setNewFormQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {...item, required: e.target.checked}
                              : item,
                          ),
                        )
                      }
                    />
                    <span>မဖြစ်မနေ</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewFormQuestions((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    className="sm:col-span-1 text-red-600 dark:text-red-400 hover:opacity-80 justify-self-end"
                    aria-label="မေးခွန်းဖယ်ရှားရန်"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {(q.kind === 'RADIO' || q.kind === 'CHECKBOX') && (
                  <input
                    type="text"
                    value={(q.options || []).join(', ')}
                    onChange={(e) =>
                      setNewFormQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim()),
                              }
                            : item,
                        ),
                      )
                    }
                    placeholder="ရွေးချယ်စရာများကို ကော်မာ (,) ခြား၍ ရေးပါ..."
                    className="w-full min-h-[36px] px-3 py-1.5 text-xs bg-white dark:bg-[#0D1526] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#525E75] dark:text-[#94A3B8]"
            >
              မလုပ်တော့ပါ
            </button>
            <button
              type="submit"
              disabled={isCreatingForm}
              className="px-5 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
            >
              {isCreatingForm && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isCreatingForm ? 'ဖန်တီးနေသည်...' : 'Google Form ဖန်တီးမည်'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Main Grid: Forms List (Left) + Form Inspector & Responses (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Forms List + Direct Form ID Opener */}
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleOpenByManualUrl}
            className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-4 space-y-2.5"
          >
            <label className="block text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9]">
              Form ID သို့မဟုတ် Edit URL ဖြင့် ဖွင့်ရန်
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualFormInput}
                onChange={(e) => setManualFormInput(e.target.value)}
                placeholder="https://docs.google.com/forms/d/.../edit"
                className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold shrink-0"
              >
                ဖွင့်ရန်
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD]">
                သင်၏ Google Forms များ ({formsList.length})
              </h3>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={formSearch}
                onChange={(e) => setFormSearch(e.target.value)}
                placeholder="Form အမည် ရှာဖွေရန်..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
              />
            </div>

            {isLoadingForms ? (
              <div className="py-8 text-center text-xs text-[#64748B] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Google Forms များ ရှာဖွေနေသည်...</span>
              </div>
            ) : filteredForms.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                Google Drive ထဲတွင် Form မတွေ့သေးပါ။ အပေါ်မှ Form အသစ်ဖန်တီးနိုင်ပါသည်။
              </p>
            ) : (
              <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                {filteredForms.map((item) => {
                  const isActive = selectedForm?.formId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void loadFormDetailsAndResponses(item.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#EFF3FA] dark:bg-[#131E36] border-[#1E3A8A] dark:border-[#60A5FA]'
                          : 'bg-[#F8FAFC] dark:bg-[#091122] border-[#E2E6EE] dark:border-[#1E2C4A] hover:border-[#94A3B8]'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9] line-clamp-1">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                        ID: {item.id}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Form Inspector & Responses */}
        <div className="lg:col-span-8 bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-xl p-5 sm:p-6">
          {isLoadingDetail ? (
            <div className="py-16 text-center text-sm text-[#64748B] flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Google Form အချက်အလက်များ ရယူနေပါသည်...</span>
            </div>
          ) : !selectedForm ? (
            <div className="py-16 text-center space-y-2">
              <ClipboardList className="w-10 h-10 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-semibold text-[#131B2E] dark:text-[#F1F5F9]">
                စီမံလိုသော Google Form တစ်ခုကို ဘယ်ဘက်စာရင်းမှ ရွေးချယ်ပါ
              </p>
              <p className="text-xs text-[#64748B]">
                သို့မဟုတ် &ldquo;Google Form အသစ်ဖန်တီးရန်&rdquo; ခလုတ်ကို နှိပ်၍ စတင်နိုင်ပါသည်။
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Selected Form Header */}
              <div className="border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                    {selectedForm.info?.title || 'Untitled Form'}
                  </h3>
                  {selectedForm.info?.description && (
                    <p className="text-xs text-[#525E75] dark:text-[#94A3B8] leading-relaxed">
                      {selectedForm.info.description}
                    </p>
                  )}
                  <p className="text-[11px] text-[#64748B] font-mono">
                    Form ID: {selectedForm.formId}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedForm.responderUri && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            selectedForm.responderUri!,
                            'responder',
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#131B2E] dark:text-[#E2E8F0] inline-flex items-center gap-1.5"
                      >
                        {copiedId === 'responder' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === 'responder' ? 'ကူးယူပြီး' : 'Form Link ကူးရန်'}</span>
                      </button>
                      <a
                        href={selectedForm.responderUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <span>Form ဖြည့်ရန် ဖွင့်မည်</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </>
                  )}
                  <a
                    href={`https://docs.google.com/forms/d/${encodeURIComponent(
                      selectedForm.formId,
                    )}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#131B2E] dark:text-[#E2E8F0] inline-flex items-center gap-1.5"
                  >
                    <span>Google Forms တွင် ဖွင့်ရန်</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingMutation({
                        kind: 'trashForm',
                        formId: selectedForm.formId,
                        formTitle: selectedForm.info?.title || selectedForm.formId,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Trash သို့ရွှေ့ရန်</span>
                  </button>
                </div>
              </div>

              {/* Inspector Sub-Tabs */}
              <div className="flex items-center gap-2 border-b border-[#EDF1EE] dark:border-[#1E2C4A] pb-2">
                <button
                  type="button"
                  onClick={() => setInspectorSubTab('questions')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                    inspectorSubTab === 'questions'
                      ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white'
                      : 'text-[#525E75] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#131E36]'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>မေးခွန်းများနှင့် ပြင်ဆင်မှု ({selectedForm.items?.length || 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorSubTab('responses')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                    inspectorSubTab === 'responses'
                      ? 'bg-[#1E3A8A] dark:bg-[#2563EB] text-white'
                      : 'text-[#525E75] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#131E36]'
                  }`}
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>ဖြေဆိုချက်များ / Responses ({responses.length})</span>
                </button>
              </div>

              {inspectorSubTab === 'questions' ? (
                <div className="space-y-6">
                  {/* Questions List */}
                  <div className="space-y-2.5">
                    {(selectedForm.items || []).length === 0 ? (
                      <p className="text-xs text-[#64748B] py-4">
                        ဤ Form ထဲတွင် မေးခွန်းများ မရှိသေးပါ။
                      </p>
                    ) : (
                      (selectedForm.items || []).map((item, idx) => (
                        <div
                          key={item.itemId || idx}
                          className="p-3.5 rounded-lg border border-[#E2E6EE] dark:border-[#1E2C4A] bg-[#F8FAFC] dark:bg-[#091122] flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                                {idx + 1}. {item.title || 'ခေါင်းစဉ်မဲ့ မေးခွန်း'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#EFF3FA] dark:bg-[#131E36] text-[10px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                                {formatQuestionTypeLabel(item)}
                              </span>
                              {item.questionItem?.question?.required && (
                                <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                                  * မဖြစ်မနေ
                                </span>
                              )}
                            </div>
                            {item.questionItem?.question?.choiceQuestion?.options && (
                              <p className="text-[11px] text-[#64748B]">
                                ရွေးချယ်စရာများ:{' '}
                                {item.questionItem.question.choiceQuestion.options
                                  .map((o) => o.value)
                                  .join(' • ')}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingMutation({
                                kind: 'deleteItem',
                                formId: selectedForm.formId,
                                formTitle:
                                  selectedForm.info?.title || selectedForm.formId,
                                itemIndex: idx,
                                itemTitle: item.title || `မေးခွန်း (${idx + 1})`,
                              })
                            }
                            className="p-1.5 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 shrink-0"
                            aria-label="မေးခွန်းဖျက်ရန်"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Update Form Title & Description */}
                  <div className="pt-4 border-t border-[#EDF1EE] dark:border-[#1E2C4A] space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD]">
                      Form ခေါင်းစဉ်နှင့် ဖော်ပြချက် ပြင်ဆင်ရန်
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editFormTitle}
                        onChange={(e) => setEditFormTitle(e.target.value)}
                        placeholder="Form ခေါင်းစဉ်"
                        className="min-h-[38px] px-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                      />
                      <input
                        type="text"
                        value={editFormDesc}
                        onChange={(e) => setEditFormDesc(e.target.value)}
                        placeholder="Form ဖော်ပြချက်"
                        className="min-h-[38px] px-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          kind: 'updateInfo',
                          formId: selectedForm.formId,
                          formTitle: selectedForm.info?.title || selectedForm.formId,
                          nextTitle: editFormTitle,
                          nextDescription: editFormDesc,
                        })
                      }
                      className="px-4 py-2 rounded-lg border border-[#1E3A8A] dark:border-[#60A5FA] text-[#1E3A8A] dark:text-[#93C5FD] text-xs font-semibold hover:bg-[#EFF3FA] dark:hover:bg-[#131E36]"
                    >
                      Form အချက်အလက် ပြောင်းလဲသိမ်းဆည်းမည်
                    </button>
                  </div>

                  {/* Add Question to Existing Form */}
                  <div className="pt-4 border-t border-[#EDF1EE] dark:border-[#1E2C4A] space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD]">
                      မေးခွန်းအသစ် ထပ်မံထည့်သွင်းရန်
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <input
                        type="text"
                        value={addQTitle}
                        onChange={(e) => setAddQTitle(e.target.value)}
                        placeholder="မေးခွန်းအသစ် ရေးသားပါ..."
                        className="sm:col-span-6 min-h-[38px] px-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                      />
                      <select
                        value={addQKind}
                        onChange={(e) => setAddQKind(e.target.value as FormQuestionKind)}
                        className="sm:col-span-4 min-h-[38px] px-2.5 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                      >
                        <option value="TEXT">စာတို (Short Answer)</option>
                        <option value="PARAGRAPH">စာပိုဒ် (Paragraph)</option>
                        <option value="RADIO">Multiple Choice</option>
                        <option value="CHECKBOX">Checkbox</option>
                      </select>
                      <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
                        <input
                          type="checkbox"
                          checked={addQRequired}
                          onChange={(e) => setAddQRequired(e.target.checked)}
                        />
                        <span>မဖြစ်မနေ</span>
                      </label>
                    </div>
                    {(addQKind === 'RADIO' || addQKind === 'CHECKBOX') && (
                      <input
                        type="text"
                        value={addQOptionsText}
                        onChange={(e) => setAddQOptionsText(e.target.value)}
                        placeholder="ရွေးချယ်စရာများ (ကော်မာခြား၍ ရေးပါ)"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-[#F8FAF9] dark:bg-[#131E36] border border-[#D4DBE8] dark:border-[#263759] rounded-lg text-[#131B2E] dark:text-[#F1F5F9]"
                      />
                    )}
                    <button
                      type="button"
                      disabled={!addQTitle.trim()}
                      onClick={() =>
                        setPendingMutation({
                          kind: 'addQuestion',
                          formId: selectedForm.formId,
                          formTitle: selectedForm.info?.title || selectedForm.formId,
                          insertIndex: selectedForm.items?.length || 0,
                          question: {
                            title: addQTitle,
                            kind: addQKind,
                            required: addQRequired,
                            options:
                              addQKind === 'RADIO' || addQKind === 'CHECKBOX'
                                ? addQOptionsText
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean)
                                : undefined,
                          },
                        })
                      }
                      className="px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>မေးခွန်းထည့်သွင်းမည်</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#525E75] dark:text-[#94A3B8]">
                      စုစုပေါင်း ဖြေဆိုမှု ({responses.length}) ခု
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void loadFormDetailsAndResponses(selectedForm.formId)
                        }
                        disabled={isLoadingResponses}
                        className="px-3 py-1.5 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isLoadingResponses ? 'animate-spin' : ''
                          }`}
                        />
                        <span>ပြန်စစ်ရန်</span>
                      </button>
                      {responses.length > 0 && (
                        <button
                          type="button"
                          onClick={handleExportResponsesCsv}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>CSV ဒေါင်းလုဒ်</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isLoadingResponses ? (
                    <div className="py-10 text-center text-xs text-[#64748B] flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>ဖြေဆိုချက်များ ရယူနေသည်...</span>
                    </div>
                  ) : responses.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#64748B]">
                      ဤ Google Form အတွက် ဖြေဆိုထားသည့် စာရင်း မရှိသေးပါ။
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                      {responses.map((resp, rIdx) => {
                        const answerEntries = Object.entries(resp.answers || {});
                        return (
                          <div
                            key={resp.responseId}
                            className="p-4 rounded-xl border border-[#E2E6EE] dark:border-[#1E2C4A] bg-[#F8FAFC] dark:bg-[#091122] space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EE] dark:border-[#1E2C4A] pb-2 text-[11px] text-[#64748B]">
                              <span className="font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                                #{rIdx + 1}{' '}
                                {resp.respondentEmail
                                  ? `— ${resp.respondentEmail}`
                                  : ''}
                              </span>
                              <span>
                                {resp.lastSubmittedTime || resp.createTime
                                  ? new Date(
                                      resp.lastSubmittedTime || resp.createTime || '',
                                    ).toLocaleString()
                                  : ''}
                              </span>
                            </div>

                            <div className="space-y-2">
                              {answerEntries.map(([qId, val]) => {
                                const qLabel =
                                  questionTitleById.get(qId) || `Question (${qId})`;
                                const ansText =
                                  val.textAnswers?.answers
                                    ?.map((a) => a.value || '')
                                    .filter(Boolean)
                                    .join(', ') || '—';
                                return (
                                  <div key={qId} className="text-xs">
                                    <p className="font-semibold text-[#334155] dark:text-[#CBD5E1]">
                                      {qLabel}
                                    </p>
                                    <p className="text-[#131B2E] dark:text-[#F1F5F9] whitespace-pre-line mt-0.5">
                                      {ansText}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Mutating / Destructive Google Forms & Drive Actions */}
      {pendingMutation && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0D1526] border border-[#E2E6EE] dark:border-[#1E2C4A] rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-[#131B2E] dark:text-[#F1F5F9]">
                  {pendingMutation.kind === 'trashForm'
                    ? 'Google Form ကို Trash ထဲရွှေ့ရန် အတည်ပြုပါ'
                    : pendingMutation.kind === 'deleteItem'
                      ? 'မေးခွန်းဖျက်ရန် အတည်ပြုပါ'
                      : 'Google Form ပြင်ဆင်မှုကို အတည်ပြုပါ'}
                </h3>
                <p className="text-xs text-[#525E75] dark:text-[#94A3B8] leading-relaxed">
                  {pendingMutation.kind === 'trashForm' &&
                    `Google Form "${pendingMutation.formTitle}" ကို Google Drive Trash ထဲသို့ ရွှေ့ပြောင်းမည် ဖြစ်ပါသည်။`}
                  {pendingMutation.kind === 'deleteItem' &&
                    `Google Form "${pendingMutation.formTitle}" ထဲမှ "${pendingMutation.itemTitle}" မေးခွန်းကို ဖျက်ပစ်မည် ဖြစ်ပါသည်။`}
                  {pendingMutation.kind === 'updateInfo' &&
                    `Google Form "${pendingMutation.formTitle}" ၏ ခေါင်းစဉ်နှင့် ဖော်ပြချက်ကို "${pendingMutation.nextTitle}" သို့ ပြောင်းလဲသိမ်းဆည်းမည် ဖြစ်ပါသည်။`}
                  {pendingMutation.kind === 'addQuestion' &&
                    `Google Form "${pendingMutation.formTitle}" ထဲသို့ "${pendingMutation.question.title}" မေးခွန်းအသစ်ကို ထည့်သွင်းမည် ဖြစ်ပါသည်။`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isApplyingMutation}
                onClick={() => setPendingMutation(null)}
                className="px-4 py-2 rounded-lg border border-[#D4DBE8] dark:border-[#263759] text-xs font-semibold text-[#525E75] dark:text-[#94A3B8]"
              >
                မလုပ်တော့ပါ (Cancel)
              </button>
              <button
                type="button"
                disabled={isApplyingMutation}
                onClick={() => void executeConfirmedMutation()}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 ${
                  pendingMutation.kind === 'trashForm' ||
                  pendingMutation.kind === 'deleteItem'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#1E3A8A] dark:bg-[#2563EB] hover:bg-[#172D6B]'
                }`}
              >
                {isApplyingMutation && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>အတည်ပြုသည် (Confirm)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
