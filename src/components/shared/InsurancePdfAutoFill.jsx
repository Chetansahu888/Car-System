// components/shared/InsurancePdfAutoFill.jsx
import { useState, useRef, useEffect } from 'react';
import { Sparkles, Upload, RefreshCw, CheckCircle, X, Settings } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import {
  parseInsurancePdf,
  getPdfParserUrl,
  setPdfParserUrl,
  hasCustomPdfParserUrl,
  testPdfParserConnection,
} from '../../api/googleSheetsClient';
import { normalizeParsedPolicy, matchVehicleFromPolicy, applyParsedPolicyToForm, checkPolicyMath, trimPdfForParsing, bytesToDataUrl } from '../../utils/insuranceAutoFill';

export default function InsurancePdfAutoFill({
  cars = [],
  disabled = false,
  autoMatchVehicle = true,
  selectedVehicle = null,
  onExtracted,
  compact = false,
}) {
  const { isAdmin } = useAuth();
  const [parsingPdf, setParsingPdf] = useState(false);
  const [parseStatus, setParseStatus] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [autoFillInfo, setAutoFillInfo] = useState(null);
  const [autoFillError, setAutoFillError] = useState('');
  const [showParserSettings, setShowParserSettings] = useState(false);
  const [parserUrlDraft, setParserUrlDraft] = useState(() => (hasCustomPdfParserUrl() ? getPdfParserUrl() : ''));
  const [testingParser, setTestingParser] = useState(false);
  const pdfInputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  const handleCancelParse = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleSaveParserUrl = async () => {
    const trimmed = parserUrlDraft.trim();
    if (!trimmed) {
      setPdfParserUrl('');
      toast.success('Reset to default Apps Script URL.');
      setShowParserSettings(false);
      return;
    }
    if (!trimmed.startsWith('https://script.google.com/')) {
      toast.error('Please paste a valid Google Apps Script Web App URL.');
      return;
    }
    setTestingParser(true);
    try {
      const check = await testPdfParserConnection(trimmed);
      setPdfParserUrl(trimmed);
      if (check.success) {
        toast.success(`PDF Parser saved! ${check.message}`);
        setAutoFillError('');
        setShowParserSettings(false);
      } else {
        toast.error(check.message);
      }
    } finally {
      setTestingParser(false);
    }
  };

  const handleAutoFillPdf = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isAllowed = file.type === 'application/pdf' || file.type.startsWith('image/');
    if (!isAllowed) {
      toast.error('Please upload a PDF or policy image (JPG/PNG/WEBP).');
      return;
    }
    if (file.size > 14 * 1024 * 1024) {
      toast.error('File is too large for Auto-Fill (max 14 MB).');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setParsingPdf(true);
    setParseStatus('Preparing policy...');
    setElapsedSec(0);
    setAutoFillError('');
    setAutoFillInfo(null);
    const started = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    try {
      const fullDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected file.'));
        reader.readAsDataURL(file);
      });

      // Speed optimization: send only pages 1–3 of multi-page PDFs to AI
      // while attaching the FULL original PDF to the form for Drive upload.
      let payloadDataUrl = fullDataUrl;
      let pageNote = '';
      if (file.type === 'application/pdf') {
        try {
          setParseStatus('Trimming pages 1–3...');
          const buf = await file.arrayBuffer();
          const trimmed = await trimPdfForParsing(buf, 3);
          if (trimmed.trimmed) {
            payloadDataUrl = bytesToDataUrl(trimmed.bytes, 'application/pdf');
            pageNote = `Read pages 1–${trimmed.sentPages} of ${trimmed.totalPages} (full PDF attached)`;
          }
        } catch {
          // Safe fallback: send original PDF if browser trimming fails.
          payloadDataUrl = fullDataUrl;
        }
      }

      if (controller.signal.aborted) return;
      setParseStatus('Reading policy...');
      const res = await parseInsurancePdf(payloadDataUrl, file.name, file.type || 'application/pdf', {
        signal: controller.signal,
      });
      if (res?.status === 'cancelled') {
        toast('Auto-fill cancelled.');
        return;
      }
      if (res?.status !== 'success' || !res?.data) {
        const msg = res?.message || 'Could not auto-fill from this PDF. Please enter manually.';
        setAutoFillError(msg);
        toast.error(msg);
        return;
      }

      const totalSec = ((Date.now() - started) / 1000).toFixed(1);
      const normalized = normalizeParsedPolicy(res.data);
      const mathCheck = checkPolicyMath(applyParsedPolicyToForm({}, res.data));
      const matchedCar = autoMatchVehicle
        ? matchVehicleFromPolicy(cars, normalized)
        : (selectedVehicle || null);
      const fileObj = {
        url: fullDataUrl,
        name: file.name,
        type: file.type || 'application/pdf',
        size: file.size,
      };

      onExtracted?.({
        rawData: res.data,
        normalized,
        fileObj,
        matchedCar,
        model: res.model || 'Gemini Flash',
        filename: file.name,
      });

      setAutoFillInfo({
        filename: file.name,
        model: res.model || 'Gemini Flash',
        durationSec: totalSec,
        pageNote,
        breakdownLines: normalized.breakdownLines || [],
        mathWarning: mathCheck.ok ? '' : mathCheck.message,
        matchedCar: matchedCar ? `${matchedCar.vehicleId} · ${matchedCar.registrationNo || matchedCar.carName}` : '',
        registrationNo: normalized.registrationNo,
        company: normalized.nameOfCompany,
        notes: normalized.notes,
      });

      if (!mathCheck.ok) {
        toast.error('Auto-filled, but premium breakdown needs a quick check!');
      } else {
        toast.success(
          autoMatchVehicle && matchedCar
            ? `Auto-filled in ${totalSec}s & matched ${matchedCar.vehicleId}! Please verify.`
            : `Auto-filled in ${totalSec}s! Please verify details.`
        );
      }
    } catch (err) {
      const msg = err?.message || 'Failed to read policy PDF.';
      setAutoFillError(msg);
      toast.error(msg);
    } finally {
      clearInterval(timer);
      if (abortRef.current === controller) abortRef.current = null;
      setParsingPdf(false);
      setParseStatus('');
    }
  };

  return (
    <div style={{
      marginBottom: compact ? 18 : 22,
      padding: compact ? '12px 14px' : '14px 16px',
      borderRadius: 12,
      background: 'linear-gradient(135deg, #f2f9f2 0%, #e9f5ee 100%)',
      border: '1px dashed #6eb37e',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: '#166534', color: '#ffffff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <Sparkles size={18} />
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#14532d' }}>
              Upload Policy PDF → Auto-Fill
            </div>
            <div style={{ fontSize: 12, color: '#4d6b52' }}>
              Works with any insurer PDF or scanned copy (Oriental, ICICI, HDFC, Bajaj, Tata AIG, etc.) — review before saving.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={handleAutoFillPdf}
            style={{ display: 'none' }}
          />
          {isAdmin && (
            <button
              type="button"
              className="btn btn-outline"
              title="Super Admin: Set dedicated PDF Parser URL"
              onClick={() => setShowParserSettings(v => !v)}
              style={{ padding: '8px 10px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Settings size={15} />
            </button>
          )}
          {parsingPdf && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleCancelParse}
              style={{ whiteSpace: 'nowrap', color: '#991b1b', borderColor: '#fecaca' }}
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={parsingPdf || disabled}
            onClick={() => pdfInputRef.current?.click()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}
          >
            {parsingPdf ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                <span>{parseStatus || 'Reading PDF...'}{elapsedSec > 0 ? ` (${elapsedSec}s)` : ''}</span>
              </>
            ) : (
              <>
                <Upload size={14} />
                <span>Upload Policy PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isAdmin && showParserSettings && (
        <div style={{
          padding: '12px',
          borderRadius: 10,
          background: '#ffffff',
          border: '1px solid #cbd5e1',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#14532d' }}>
            Dedicated PDF Parser Web App URL (Super Admin Only)
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="url"
              className="form-input"
              style={{ flex: '1 1 280px', fontSize: 12.5 }}
              placeholder="https://script.google.com/macros/s/.../exec"
              value={parserUrlDraft}
              onChange={e => setParserUrlDraft(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={testingParser}
              onClick={handleSaveParserUrl}
              style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}
            >
              {testingParser ? 'Testing...' : 'Save & Test'}
            </button>
            {hasCustomPdfParserUrl() && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => { setParserUrlDraft(''); setPdfParserUrl(''); toast.success('Reset to default URL.'); }}
                style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}
              >
                Reset
              </button>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: '#64748b' }}>
            Leave empty to use the built-in default PDF Parser URL (works on all devices automatically). Override only if deploying a new <code>PdfParser.gs</code> Web App.
          </div>
        </div>
      )}

      {autoFillInfo && (
        <div style={{
          padding: '10px 12px',
          borderRadius: 9,
          background: '#ffffff',
          border: '1px solid #bbf7d0',
          fontSize: 12.5,
          color: '#14532d',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}>
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle size={14} color="#15803d" />
            <span>
              Policy details extracted from {autoFillInfo.filename}
              {autoFillInfo.durationSec ? ` in ${autoFillInfo.durationSec}s` : ''}
              {' — '}
              {autoFillInfo.pageNote || 'PDF attached below'}
            </span>
          </div>
          <div style={{ color: '#334155' }}>
            {autoFillInfo.matchedCar ? (
              <>Matched vehicle: <strong>{autoFillInfo.matchedCar}</strong>. </>
            ) : autoFillInfo.registrationNo ? (
              <>Detected Reg. No.: <strong>{autoFillInfo.registrationNo}</strong>{autoMatchVehicle ? ' (please select vehicle manually)' : ''}. </>
            ) : null}
            Please verify dates, discounts, GST &amp; Total Premium before clicking Save.
          </div>
          {autoFillInfo.breakdownLines?.length > 0 && (
            <div style={{
              marginTop: 6,
              padding: '10px 12px',
              borderRadius: 8,
              background: '#f8fafc',
              border: '1px solid #dce6dc',
              color: '#334155',
              fontSize: 12,
              lineHeight: 1.55,
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                <strong style={{ color: '#14532d', fontSize: 12.5 }}>Premium Calculation Summary</strong>
                <span style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: autoFillInfo.mathWarning ? '#fef3c7' : '#dcfce7',
                  color: autoFillInfo.mathWarning ? '#92400e' : '#166534',
                  border: `1px solid ${autoFillInfo.mathWarning ? '#fcd34d' : '#bbf7d0'}`,
                }}>
                  {autoFillInfo.mathWarning ? 'Review Required' : 'Matched with Policy Total'}
                </span>
              </div>
              {autoFillInfo.breakdownLines.map((line, i) => (
                <span
                  key={i}
                  style={line.startsWith('Total Payable:') ? {
                    marginTop: 4,
                    paddingTop: 5,
                    borderTop: '1px dashed #cbd5e1',
                    fontWeight: 700,
                    color: '#0f172a',
                  } : undefined}
                >
                  {line}
                </span>
              ))}
            </div>
          )}
          {autoFillInfo.notes && (
            <div style={{ color: '#475569', fontSize: 12 }}>
              <strong>Note:</strong> {autoFillInfo.notes}
            </div>
          )}
          {autoFillInfo.mathWarning && (
            <div style={{
              marginTop: 4,
              padding: '8px 10px',
              borderRadius: 7,
              background: '#fffbeb',
              border: '1px solid #fcd34d',
              color: '#92400e',
              fontSize: 12,
              fontWeight: 600,
            }}>
              ⚠️ {autoFillInfo.mathWarning}
            </div>
          )}
        </div>
      )}

      {autoFillError && (
        <div style={{
          padding: '10px 12px',
          borderRadius: 9,
          background: '#fef2f2',
          border: '1px solid #fecaca',
          fontSize: 12.5,
          color: '#991b1b',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 8,
        }}>
          <span>{autoFillError}</span>
          <button
            type="button"
            onClick={() => setAutoFillError('')}
            style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: 0, flexShrink: 0 }}
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
