// api/googleSheetsClient.js

const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbycTpVc1YXrUEaKOgle08gyXPH1NJqo-GBiLfqGs9XM3hq2FK_jpzm8JTS9s5FeMisP/exec';
const DEFAULT_PDF_PARSER_URL = 'https://script.google.com/macros/s/AKfycbywzyg7KKmkmzQgOh-hX1U2wkyuD7pZF6iqdFMiezPQleT5mvMG50fdKZ2hlp-nMv_1/exec';

export const getScriptUrl = () => {
  try {
    const customUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('cms_script_url') : null;
    if (customUrl && customUrl.trim().startsWith('http') && customUrl.includes('script.google.com')) {
      return customUrl.trim();
    }
  } catch (e) {}

  try {
    const envUrl = import.meta.env?.VITE_SCRIPT_URL;
    if (envUrl && envUrl.trim().startsWith('http') && !envUrl.includes('YOUR_GOOGLE_APPS_SCRIPT_URL')) {
      return envUrl.trim();
    }
  } catch (e) {}

  return DEFAULT_SCRIPT_URL;
};

export const setScriptUrl = (url) => {
  if (!url) {
    localStorage.removeItem('cms_script_url');
  } else {
    localStorage.setItem('cms_script_url', url.trim());
  }
};

export const testConnection = async (urlToTest) => {
  const url = urlToTest || getScriptUrl();
  if (!url) {
    return { success: false, message: 'No Google Apps Script URL provided.' };
  }
  try {
    const endpoint = `${url}?action=ping&_t=${Date.now()}`;
    const res = await fetch(endpoint, { method: 'GET', mode: 'cors' });
    const json = await res.json();
    if (json.status === 'ok' || json.status === 'success') {
      return { success: true, message: 'Google Sheets & Drive connected successfully!', data: json };
    }
    return { success: false, message: json.message || 'Received unexpected response from script.' };
  } catch (err) {
    return {
      success: false,
      message: `Failed to connect: ${err.message}`
    };
  }
};

export const uploadFileToDrive = async (fileData, filename, mimeType) => {
  const url = getScriptUrl();
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({
        action: 'upload_file',
        fileData: fileData,
        filename: filename,
        mimeType: mimeType
      })
    });
    const json = await res.json();
    if (json.status === 'success' && json.url) {
      return json.url;
    }
    return null;
  } catch (err) {
    console.warn('Direct Google Drive upload failed, file will sync with record:', err);
    return null;
  }
};

export const fetchFromSheet = async (action = 'getAll', sheetName = null) => {
  const url = getScriptUrl();
  if (!url) return null;
  try {
    const query = sheetName ? `sheet=${encodeURIComponent(sheetName)}` : `action=${encodeURIComponent(action)}`;
    const res = await fetch(`${url}?${query}&_t=${Date.now()}`, { redirect: 'follow' });
    const json = await res.json();
    if (json.status === 'success') {
      return json.data;
    }
    return null;
  } catch (err) {
    console.warn('Google Sheets fetch failed, falling back to local store:', err);
    return null;
  }
};

export const postJsonToSheet = async (payload) => {
  const url = getScriptUrl();
  if (!url) return { status: 'error', message: 'Google Apps Script URL is not configured.' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    return JSON.parse(text);
  } catch (err) {
    return { status: 'error', message: err.message || 'Network error while contacting authentication server.' };
  }
};

export const getPdfParserUrl = () => {
  try {
    const customUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('cms_pdf_parser_url') : null;
    if (customUrl && customUrl.trim().startsWith('http')) {
      return customUrl.trim();
    }
  } catch (e) {}

  try {
    const envUrl = import.meta.env?.VITE_PDF_PARSER_URL;
    if (envUrl && envUrl.trim().startsWith('http')) {
      return envUrl.trim();
    }
  } catch (e) {}

  return DEFAULT_PDF_PARSER_URL || getScriptUrl();
};

export const setPdfParserUrl = (url) => {
  try {
    if (!url || !url.trim()) {
      localStorage.removeItem('cms_pdf_parser_url');
    } else {
      localStorage.setItem('cms_pdf_parser_url', url.trim());
    }
  } catch (e) {}
};

export const hasCustomPdfParserUrl = () => {
  try {
    return !!(typeof localStorage !== 'undefined' && localStorage.getItem('cms_pdf_parser_url'));
  } catch (e) {
    return false;
  }
};

export const testPdfParserConnection = async (urlToTest) => {
  const url = (urlToTest || getPdfParserUrl()).trim();
  if (!url || !url.startsWith('http')) {
    return { success: false, message: 'Please enter a valid Web App URL.' };
  }
  try {
    const res = await fetch(`${url}?action=ping&_t=${Date.now()}`, { method: 'GET', redirect: 'follow' });
    const json = await res.json();
    if (json.status === 'ok') {
      if (json.hasKey === false) {
        return { success: false, message: 'Connected, but GEMINI_API_KEY is missing in Script Properties.' };
      }
      return { success: true, message: `Connected! Model: ${json.model || 'gemini-3.8-flash'}` };
    }
    return { success: false, message: json.message || 'Unexpected response from PDF Parser.' };
  } catch (err) {
    return { success: false, message: `Connection failed: ${err.message}` };
  }
};

export const parseInsurancePdf = async (fileData, filename, mimeType = 'application/pdf', options = {}) => {
  const url = getPdfParserUrl();
  if (!url) return { status: 'error', message: 'PDF Parser URL is not configured.' };
  let token = '';
  try {
    token = typeof localStorage !== 'undefined' ? (localStorage.getItem('cms_session_token') || '') : '';
  } catch (e) {}

  const timeoutMs = Number(options.timeoutMs) || 45000;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      return { status: 'cancelled', message: 'Auto-fill cancelled.' };
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      body: JSON.stringify({
        action: 'parse_insurance_pdf',
        token,
        fileData,
        filename,
        mimeType,
      }),
    });
    const text = await res.text();
    return JSON.parse(text);
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      if (timedOut) {
        return {
          status: 'error',
          code: 'TIMEOUT',
          message: `AI server took too long (${Math.round(timeoutMs / 1000)}s timeout — temporary high demand). Please try again shortly or fill manually.`,
        };
      }
      return { status: 'cancelled', message: 'Auto-fill cancelled.' };
    }
    return { status: 'error', message: err.message || 'Network error while contacting PDF Parser.' };
  } finally {
    clearTimeout(timeoutId);
    if (options.signal) options.signal.removeEventListener('abort', onExternalAbort);
  }
};

export const sendToSheet = async (payload) => {
  const url = getScriptUrl();
  if (!url) return null;
  try {
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    return true;
  } catch (err) {
    console.warn('Google Sheets POST failed:', err);
    return false;
  }
};
