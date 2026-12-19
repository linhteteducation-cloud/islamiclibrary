const FORMS_API_BASE = 'https://forms.googleapis.com/v1';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

export interface GoogleFormSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export type FormQuestionKind = 'TEXT' | 'PARAGRAPH' | 'RADIO' | 'CHECKBOX';

export interface GoogleFormQuestionOption {
  value: string;
}

export interface GoogleFormItem {
  itemId?: string;
  title?: string;
  description?: string;
  questionItem?: {
    question?: {
      questionId?: string;
      required?: boolean;
      textQuestion?: {
        paragraph?: boolean;
      };
      choiceQuestion?: {
        type?: 'RADIO' | 'CHECKBOX' | 'DROP_DOWN';
        options?: GoogleFormQuestionOption[];
      };
    };
  };
  questionGroupItem?: {
    questions?: Array<{
      questionId?: string;
      rowQuestion?: {title?: string};
    }>;
  };
}

export interface GoogleFormResource {
  formId: string;
  info?: {
    title?: string;
    documentTitle?: string;
    description?: string;
  };
  responderUri?: string;
  linkedSheetId?: string;
  items?: GoogleFormItem[];
}

export interface GoogleFormAnswerValue {
  questionId?: string;
  textAnswers?: {
    answers?: Array<{value?: string}>;
  };
}

export interface GoogleFormResponseItem {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<string, GoogleFormAnswerValue>;
}

export interface CreateFormQuestionDraft {
  title: string;
  kind: FormQuestionKind;
  required?: boolean;
  options?: string[];
}

export class FormsApiError extends Error {
  status: number;
  isServiceDisabled: boolean;
  isUnauthorized: boolean;
  activationUrl?: string;

  constructor(
    message: string,
    options: {
      status: number;
      isServiceDisabled?: boolean;
      isUnauthorized?: boolean;
      activationUrl?: string;
    },
  ) {
    super(message);
    this.name = 'FormsApiError';
    this.status = options.status;
    this.isServiceDisabled = Boolean(options.isServiceDisabled);
    this.isUnauthorized = Boolean(options.isUnauthorized);
    this.activationUrl = options.activationUrl;
  }
}

interface GoogleErrorPayload {
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{reason?: string; message?: string}>;
    details?: Array<{
      reason?: string;
      metadata?: {activationUrl?: string};
      links?: Array<{url?: string}>;
    }>;
  };
}

function parseFormsApiError(
  status: number,
  rawBody: string,
  fallbackAction: string,
): FormsApiError {
  try {
    const parsed = JSON.parse(rawBody) as GoogleErrorPayload;
    const errObj = parsed?.error;
    const rawMsg = errObj?.message || '';
    const lower = rawMsg.toLowerCase();

    const isUnauthorized = status === 401;
    const isServiceDisabled =
      status === 403 &&
      (lower.includes('has not been used in project') ||
        lower.includes('is disabled') ||
        errObj?.errors?.some((e) => e.reason === 'accessNotConfigured') ||
        errObj?.details?.some((d) => d.reason === 'SERVICE_DISABLED'));

    let activationUrl: string | undefined;
    for (const detail of errObj?.details || []) {
      if (detail.metadata?.activationUrl) {
        activationUrl = detail.metadata.activationUrl;
        break;
      }
      if (detail.links?.[0]?.url) {
        activationUrl = detail.links[0].url;
        break;
      }
    }
    if (!activationUrl) {
      const urlMatch = rawMsg.match(/https:\/\/console\.developers\.google\.com\/[^\s"']+/);
      if (urlMatch) activationUrl = urlMatch[0];
    }

    if (isUnauthorized) {
      return new FormsApiError(
        'Google Workspace Session သက်တမ်းကုန်ဆုံးသွားပါသည်။ ကျေးဇူးပြု၍ Google Drive & Forms ကို ပြန်လည်ချိတ်ဆက်ပါ။',
        {status, isUnauthorized: true},
      );
    }

    if (isServiceDisabled) {
      return new FormsApiError(
        'Google Cloud Project တွင် Google Forms API ကို မဖွင့်ရသေးပါ။ အောက်ပါခလုတ်ကို နှိပ်၍ Enable ပြုလုပ်ပြီး ပြန်လည်စစ်ဆေးပါ။',
        {
          status,
          isServiceDisabled: true,
          activationUrl:
            activationUrl ||
            'https://console.developers.google.com/apis/api/forms.googleapis.com/overview',
        },
      );
    }

    if (status === 403 && lower.includes('insufficient')) {
      return new FormsApiError(
        'Google Forms ခွင့်ပြုချက် (Scope) မပြည့်စုံပါ။ Google နှင့် ပြန်လည်ချိတ်ဆက်၍ Forms ခွင့်ပြုချက်ကို အတည်ပြုပါ။',
        {status, isUnauthorized: true},
      );
    }

    return new FormsApiError(rawMsg || fallbackAction, {status});
  } catch {
    return new FormsApiError(rawBody || fallbackAction, {
      status,
      isUnauthorized: status === 401,
    });
  }
}

export function extractGoogleFormId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (/\/forms\/d\/e\//i.test(trimmed)) {
    throw new Error(
      'Public Responder URL (/d/e/...) မဟုတ်ဘဲ Form Edit URL (https://docs.google.com/forms/d/<ID>/edit) သို့မဟုတ် Form ID ကို ထည့်သွင်းပါ။',
    );
  }

  const match = trimmed.match(/\/forms\/d\/([a-zA-Z0-9_-]{10,200})/);
  if (match?.[1]) {
    return match[1];
  }

  if (/^[a-zA-Z0-9_-]{10,200}$/.test(trimmed)) {
    return trimmed;
  }

  throw new Error('မှန်ကန်သော Google Form ID သို့မဟုတ် Form Edit URL ထည့်သွင်းပါ။');
}

function encodeSafeFormId(formId: string): string {
  const clean = formId.trim();
  if (!/^[a-zA-Z0-9_-]{5,200}$/.test(clean)) {
    throw new Error('မှန်ကန်သော Google Form ID မဟုတ်ပါ။');
  }
  return encodeURIComponent(clean);
}

export async function listUserGoogleForms(
  accessToken: string,
): Promise<GoogleFormSummary[]> {
  const q = "mimeType='application/vnd.google-apps.form' and trashed=false";
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    q,
  )}&fields=${encodeURIComponent(
    'files(id,name,modifiedTime,webViewLink)',
  )}&orderBy=modifiedTime desc&pageSize=30`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'Google Forms စာရင်းရယူရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const data = (await res.json()) as {files?: GoogleFormSummary[]};
  return Array.isArray(data.files) ? data.files : [];
}

export async function getGoogleForm(
  accessToken: string,
  formId: string,
): Promise<GoogleFormResource> {
  const safeId = encodeSafeFormId(formId);
  const res = await fetch(`${FORMS_API_BASE}/forms/${safeId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'Google Form အချက်အလက် ဖတ်ရှုရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  return (await res.json()) as GoogleFormResource;
}

export async function listGoogleFormResponses(
  accessToken: string,
  formId: string,
): Promise<GoogleFormResponseItem[]> {
  const safeId = encodeSafeFormId(formId);
  const res = await fetch(
    `${FORMS_API_BASE}/forms/${safeId}/responses?pageSize=50`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'Google Form ဖြေဆိုချက်များ (Responses) ရယူရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const data = (await res.json()) as {responses?: GoogleFormResponseItem[]};
  return Array.isArray(data.responses) ? data.responses : [];
}

function buildCreateItemRequest(
  question: CreateFormQuestionDraft,
  index: number,
) {
  const cleanTitle = question.title.trim().slice(0, 300);
  const required = Boolean(question.required);

  if (question.kind === 'RADIO' || question.kind === 'CHECKBOX') {
    const cleanOptions = (question.options || [])
      .map((opt) => opt.trim())
      .filter(Boolean)
      .slice(0, 25);
    const resolvedOptions =
      cleanOptions.length > 0 ? cleanOptions : ['ရွေးချယ်စရာ ၁', 'ရွေးချယ်စရာ ၂'];

    return {
      createItem: {
        item: {
          title: cleanTitle,
          questionItem: {
            question: {
              required,
              choiceQuestion: {
                type: question.kind,
                options: resolvedOptions.map((value) => ({value})),
              },
            },
          },
        },
        location: {index},
      },
    };
  }

  return {
    createItem: {
      item: {
        title: cleanTitle,
        questionItem: {
          question: {
            required,
            textQuestion: {
              paragraph: question.kind === 'PARAGRAPH',
            },
          },
        },
      },
      location: {index},
    },
  };
}

export async function createGoogleForm(
  accessToken: string,
  payload: {
    title: string;
    description?: string;
    questions?: CreateFormQuestionDraft[];
  },
): Promise<GoogleFormResource> {
  const cleanTitle = payload.title.trim().slice(0, 240);
  if (!cleanTitle) {
    throw new Error('Google Form ခေါင်းစဉ် ထည့်သွင်းပါ။');
  }

  const createRes = await fetch(`${FORMS_API_BASE}/forms`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title: cleanTitle,
        documentTitle: cleanTitle,
      },
    }),
  });

  if (!createRes.ok) {
    throw parseFormsApiError(
      createRes.status,
      await createRes.text(),
      'Google Form အသစ်ဖန်တီးရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const createdForm = (await createRes.json()) as GoogleFormResource;
  const requests: Record<string, unknown>[] = [];

  const cleanDesc = (payload.description || '').trim().slice(0, 2000);
  if (cleanDesc) {
    requests.push({
      updateFormInfo: {
        info: {
          description: cleanDesc,
        },
        updateMask: 'description',
      },
    });
  }

  const validQuestions = (payload.questions || []).filter((q) => q.title.trim());
  validQuestions.forEach((q, idx) => {
    requests.push(buildCreateItemRequest(q, idx));
  });

  if (requests.length > 0) {
    const safeId = encodeSafeFormId(createdForm.formId);
    const batchRes = await fetch(
      `${FORMS_API_BASE}/forms/${safeId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          includeFormInResponse: true,
          requests,
        }),
      },
    );

    if (!batchRes.ok) {
      throw parseFormsApiError(
        batchRes.status,
        await batchRes.text(),
        'Google Form မေးခွန်းများ ထည့်သွင်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      );
    }

    const batchData = (await batchRes.json()) as {form?: GoogleFormResource};
    if (batchData.form) {
      return batchData.form;
    }
  }

  return createdForm;
}

export async function updateGoogleFormInfo(
  accessToken: string,
  formId: string,
  payload: {title: string; description: string},
): Promise<GoogleFormResource> {
  const safeId = encodeSafeFormId(formId);
  const cleanTitle = payload.title.trim().slice(0, 240);
  const cleanDesc = payload.description.trim().slice(0, 2000);
  if (!cleanTitle) {
    throw new Error('Google Form ခေါင်းစဉ် ထည့်သွင်းပါ။');
  }

  const res = await fetch(`${FORMS_API_BASE}/forms/${safeId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      includeFormInResponse: true,
      requests: [
        {
          updateFormInfo: {
            info: {
              title: cleanTitle,
              description: cleanDesc,
            },
            updateMask: 'title,description',
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'Google Form အချက်အလက် ပြင်ဆင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const data = (await res.json()) as {form?: GoogleFormResource};
  if (!data.form) {
    return getGoogleForm(accessToken, formId);
  }
  return data.form;
}

export async function addQuestionToGoogleForm(
  accessToken: string,
  formId: string,
  question: CreateFormQuestionDraft,
  insertIndex: number,
): Promise<GoogleFormResource> {
  const safeId = encodeSafeFormId(formId);
  if (!question.title.trim()) {
    throw new Error('မေးခွန်းစာသား ထည့်သွင်းပါ။');
  }

  const res = await fetch(`${FORMS_API_BASE}/forms/${safeId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      includeFormInResponse: true,
      requests: [buildCreateItemRequest(question, Math.max(0, insertIndex))],
    }),
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'မေးခွန်းအသစ် ထည့်သွင်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const data = (await res.json()) as {form?: GoogleFormResource};
  if (!data.form) {
    return getGoogleForm(accessToken, formId);
  }
  return data.form;
}

export async function deleteGoogleFormItem(
  accessToken: string,
  formId: string,
  itemIndex: number,
): Promise<GoogleFormResource> {
  const safeId = encodeSafeFormId(formId);
  const res = await fetch(`${FORMS_API_BASE}/forms/${safeId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      includeFormInResponse: true,
      requests: [
        {
          deleteItem: {
            location: {index: Math.max(0, itemIndex)},
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'မေးခွန်းဖျက်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }

  const data = (await res.json()) as {form?: GoogleFormResource};
  if (!data.form) {
    return getGoogleForm(accessToken, formId);
  }
  return data.form;
}

export async function trashGoogleFormInDrive(
  accessToken: string,
  formId: string,
): Promise<void> {
  const safeId = encodeSafeFormId(formId);
  const res = await fetch(`${DRIVE_API_BASE}/files/${safeId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({trashed: true}),
  });

  if (!res.ok) {
    throw parseFormsApiError(
      res.status,
      await res.text(),
      'Google Form ကို Trash ထဲရွှေ့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
    );
  }
}
