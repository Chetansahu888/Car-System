import Select from '../components/ui/Select';
// pages/AccidentClaims.jsx
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useFirmName } from '../hooks/useFirmName';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Search, Eye, Edit2, Trash2, X, Wrench, Shield, FileText, User, CheckCircle, Lock, Clock, CheckCircle2, FileCheck, ChevronRight, Layers, BanknoteArrowDown } from 'lucide-react';
import toast from 'react-hot-toast';
import { getClaims, addClaim, updateClaim, processAccidentClaim, deleteClaim, getRepairs, getCars, getInsurance, getDeliveries, onStoreUpdate, syncAllFromSheets, syncPendingRepairClaims } from '../store/dataStore';
import LoadingOverlay from '../components/ui/LoadingOverlay';
import { generateClaimNo, generateId } from '../utils/idGenerator';
import { formatDate, today, toInputDate, calculateExpectedSettlementDate, getClaimTATDays } from '../utils/dateUtils';
import { validateForm, required } from '../utils/validators';
import { CLAIM_STATUS_STEPS, ITEMS_PER_PAGE, SURVEY_STATUS, CLAIM_TYPES, CLAIM_MODES } from '../constants';
import { useAuth, PAGE_KEYS } from '../context/AuthContext';
import ReadOnlyNotice from '../components/shared/ReadOnlyNotice';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import FileUpload from '../components/ui/FileUpload';
import SpeedingCarLoader from '../components/ui/SpeedingCarLoader';
import { openDocument } from '../utils/fileUtils';
import { uploadFileToDrive } from '../api/googleSheetsClient';
import { isStage1Completed, isStage2Completed, isStage3Completed, isStage4Completed, isStage4Pending, isClaimRejected, isCashlessClaim, getClaimCurrentStage } from '../utils/claimWorkflow';

const EMPTY_CLAIM = {
  repairNo: '', vehicleId: '', vehicleName: '', registrationNo: '',
  dateOfAccident: '', timeOfAccident: '', accidentLocation: '', accidentReason: '',
  policyValidity: '', insuranceClaim: 'Yes', estimatedClaimAmount: '',
  typeOfClaim: 'Own Damage', claimMode: 'Cashless Claim (Network Garage)',
  accidentPhotos: null, firRequired: 'No', firCopy: null, policeReport: null, otherDocuments: null, paymentReceipt: null,
  claimIntimatedDate: '', claimIntimationNo: '', surveyorName: '', surveyorMobileNo: '',
  surveyDate: '', surveyStatus: 'Pending', claimStatus: 'Claim Not Intimated',
  expectedSettlementDate: '',
  claimApprovedAmount: '', claimRejectedReason: '', claimSettlementDate: '', remarks: ''
};

// ─── FULL NEW / EDIT CLAIM FORM ───────────────────────────────────────────────
const ClaimForm = ({ claim, claims, repairs, onClose, onSaved, preselectedRepairNo }) => {
  const isEdit = !!claim;
  const getInitialVehicleId = () => {
    if (claim?.vehicleId) return claim.vehicleId;
    if (claim?.repairNo) {
      const r = repairs.find(x => x.repairNo === claim.repairNo);
      return r?.vehicleId || '';
    }
    return '';
  };
  const initialType = isEdit ? (claim.typeOfClaim || 'Own Damage') : 'Own Damage';
  const initialMode = (isEdit && claim.claimMode && (claim.claimMode.includes('Cashless') || claim.claimMode.includes('Reimbursement')))
    ? claim.claimMode
    : 'Cashless Claim (Network Garage)';
  const baseAccidentDate = isEdit ? (claim.dateOfAccident || claim.claimIntimatedDate || today()) : today();
  const isExpValid = claim?.expectedSettlementDate && /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(claim.expectedSettlementDate);
  const isExpSameAsAccident = isExpValid && (
    formatDate(claim.expectedSettlementDate) === formatDate(baseAccidentDate) ||
    toInputDate(claim.expectedSettlementDate) === toInputDate(baseAccidentDate)
  );
  const initialExpDate = (isEdit && isExpValid && !isExpSameAsAccident)
    ? claim.expectedSettlementDate
    : calculateExpectedSettlementDate(baseAccidentDate, initialMode);

  const [form, setForm] = useState(isEdit
    ? { ...claim, vehicleId: getInitialVehicleId(), typeOfClaim: initialType, claimMode: initialMode, expectedSettlementDate: initialExpDate }
    : { ...EMPTY_CLAIM, repairNo: preselectedRepairNo || '', typeOfClaim: initialType, claimMode: initialMode, expectedSettlementDate: initialExpDate }
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (field, val) => setForm(f => ({ ...f, [field]: val }));

  const handleRepairSelect = async (repairNo) => {
    const repair = repairs.find(r => r.repairNo === repairNo);
    let insComp = form.insuranceCompany || '';
    if (!insComp && repair) {
      try {
        const insList = await getInsurance();
        const ins = insList.find(i => i.vehicleId === repair.vehicleId || (repair.carName && i.carName?.toLowerCase() === repair.carName?.toLowerCase()));
        if (ins) insComp = ins.nameOfCompany || ins.insuranceCompany || '';
      } catch (e) {}
    }
    const selType = repair?.typeOfClaim || form.typeOfClaim || 'Own Damage';
    const selMode = repair?.claimMode || form.claimMode || 'Cashless Claim (Network Garage)';
    const baseD = form.dateOfAccident || repair?.dateOfAccident || today();
    const expD = calculateExpectedSettlementDate(baseD, selMode);
    setForm(f => ({
      ...f,
      repairNo,
      vehicleId: repair?.vehicleId || '',
      vehicleName: repair?.carName || '',
      registrationNo: repair?.registrationNo || f.registrationNo || '',
      dateOfAccident: baseD,
      accidentReason: f.accidentReason || repair?.reasonForRepair || '',
      accidentLocation: f.accidentLocation || '',
      driverName: f.driverName || repair?.whoTakingCar || '',
      insuranceCompany: f.insuranceCompany || repair?.insuranceCompany || insComp,
      estimatedClaimAmount: f.estimatedClaimAmount || repair?.estimatedClaimAmount || '',
      typeOfClaim: selType,
      claimMode: selMode,
      expectedSettlementDate: expD,
    }));
  };

  useEffect(() => {
    if (preselectedRepairNo && !isEdit) handleRepairSelect(preselectedRepairNo);
  }, [preselectedRepairNo]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validateForm(form, { repairNo: [required], dateOfAccident: [required] });
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setSaving(true);
    try {
      const processedForm = { ...form };
      const docFields = [
        { key: 'accidentPhotos', name: `${claim?.claimNo || 'CLM'}_AccidentPhotos` },
        { key: 'policeReport', name: `${claim?.claimNo || 'CLM'}_PoliceReport` },
        { key: 'firCopy', name: `${claim?.claimNo || 'CLM'}_FIRCopy` },
        { key: 'otherDocuments', name: `${claim?.claimNo || 'CLM'}_OtherDoc` },
      ];
      for (const df of docFields) {
        let docVal = processedForm[df.key];
        if (docVal && typeof docVal === 'object' && docVal.url) {
          if (typeof docVal.url === 'string' && docVal.url.startsWith('data:')) {
            const driveUrl = await uploadFileToDrive(docVal.url, df.name, docVal.type);
            processedForm[df.key] = driveUrl || docVal.url;
          } else {
            processedForm[df.key] = docVal.url;
          }
        }
      }

      if (isEdit) {
        await updateClaim(claim.claimNo, { ...processedForm, updatedAt: new Date().toISOString() });
        toast.success('Claim updated');
      } else {
        const claimNo = generateClaimNo(claims);
        await addClaim({ ...processedForm, claimNo, id: generateId(), timestamp: new Date().toISOString(), createdAt: new Date().toISOString() });
        toast.success(`Claim ${claimNo} registered`);
      }
      onSaved();
    } catch (err) {
      toast.error(err.message || 'Failed to save claim');
    } finally { setSaving(false); }
  };

  return (
    <form onSubmit={handleSubmit} style={{ position: 'relative' }}>
      <LoadingOverlay isVisible={saving} />
      {isEdit && (
        <div style={{ padding: '10px 16px', background: '#ffedd5', borderRadius: 12, border: '1px solid #fed7aa', marginBottom: 20, fontSize: 13.5, color: '#c2410c', fontWeight: 700 }}>
          📋 Claim No: <span style={{ color: '#0f172a' }}>{claim.claimNo}</span>
        </div>
      )}

      <div className="form-section-header">
        <div className="form-section-icon"><Wrench size={18} strokeWidth={2.2} /></div>
        <div className="form-section-title">Repair Reference</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div className="form-group">
          <label className="form-label">Repair No. <span className="required">*</span></label>
          <Select className={`form-select ${errors.repairNo ? 'error' : ''}`} value={form.repairNo}
            onChange={e => handleRepairSelect(e.target.value)} disabled={isEdit}>
            <option value="">Select repair</option>
            {repairs.filter(r => r.insuranceToBeClaimed === 'Yes').map(r => (
              <option key={r.repairNo} value={r.repairNo}>{r.repairNo} — {r.carName} {r.vehicleId ? `(${r.vehicleId})` : ''}</option>
            ))}
          </Select>
          {errors.repairNo && <span className="form-error">{errors.repairNo}</span>}
        </div>
        <div className="form-group">
          <label className="form-label">Vehicle ID</label>
          <input className="form-input" value={form.vehicleId || ''} readOnly style={{ opacity: 0.8, background: '#f8fafc', fontFamily: 'monospace', fontWeight: 600 }} placeholder="Auto-populated from Repair" />
        </div>
        <div className="form-group">
          <label className="form-label">Vehicle Name</label>
          <input className="form-input" value={form.vehicleName} readOnly style={{ opacity: 0.8, background: '#f8fafc' }} />
        </div>
        <div className="form-group">
          <label className="form-label">Registration No.</label>
          <input className="form-input" value={form.registrationNo} onChange={e => set('registrationNo', e.target.value)} />
        </div>
      </div>

      <div className="form-section-header">
        <div className="form-section-icon"><AlertTriangle size={18} strokeWidth={2.2} /></div>
        <div className="form-section-title">Accident Incident Details</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div className="form-group">
          <label className="form-label">Date of Accident <span className="required">*</span></label>
          <input type="date" className="form-input" value={toInputDate(form.dateOfAccident) || form.dateOfAccident || ''} onChange={e => set('dateOfAccident', e.target.value)} />
          {errors.dateOfAccident && <span className="form-error">{errors.dateOfAccident}</span>}
        </div>
        <div className="form-group">
          <label className="form-label">Time of Accident</label>
          <input type="time" className="form-input" value={form.timeOfAccident} onChange={e => set('timeOfAccident', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Accident Location</label>
          <input className="form-input" value={form.accidentLocation} onChange={e => set('accidentLocation', e.target.value)} placeholder="Location / address" />
        </div>
        <div className="form-group">
          <label className="form-label">Driver Name</label>
          <input className="form-input" value={form.driverName} onChange={e => set('driverName', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Driver Mobile No.</label>
          <input className="form-input" value={form.driverMobileNo} onChange={e => set('driverMobileNo', e.target.value)} />
        </div>
        <div className="form-group" style={{ gridColumn: '1/-1' }}>
          <label className="form-label">Accident Reason / Description</label>
          <textarea className="form-textarea" rows={3} value={form.accidentReason} onChange={e => set('accidentReason', e.target.value)} placeholder="Describe how the accident occurred..." style={{ resize: 'vertical' }} />
        </div>
      </div>

      <div className="form-section-header">
        <div className="form-section-icon"><Shield size={18} strokeWidth={2.2} /></div>
        <div className="form-section-title">Insurance & Policy Coverage</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div className="form-group">
          <label className="form-label">Insurance Company</label>
          <input className="form-input" value={form.insuranceCompany} onChange={e => set('insuranceCompany', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Policy No.</label>
          <input className="form-input" value={form.policyNo} onChange={e => set('policyNo', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Policy Validity</label>
          <input type="date" className="form-input" value={form.policyValidity} onChange={e => set('policyValidity', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Estimated Claim Amount (₹)</label>
          <input type="number" className="form-input" value={form.estimatedClaimAmount} onChange={e => set('estimatedClaimAmount', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Type Of Claim</label>
          <Select
            className="form-select"
            value={form.typeOfClaim || 'Own Damage'}
            onChange={e => set('typeOfClaim', e.target.value)}
          >
            {CLAIM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </Select>
        </div>
        <div className="form-group">
          <label className="form-label">Claim Settlement Mode</label>
          <Select
            className="form-select"
            value={form.claimMode || 'Cashless Claim (Network Garage)'}
            onChange={e => {
              const val = e.target.value;
              const baseD = form.claimIntimatedDate || form.dateOfAccident || today();
              const expD = calculateExpectedSettlementDate(baseD, val);
              setForm(f => ({ ...f, claimMode: val, expectedSettlementDate: expD }));
            }}
          >
            {CLAIM_MODES.map(m => <option key={m} value={m}>{m}</option>)}
          </Select>
          {form.claimMode?.includes('Cashless') && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: '#0284c7', background: '#f0f9ff', padding: '6px 10px', borderRadius: 6, border: '1px solid #bae6fd', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>⚡ <strong>TAT: 24–48 Ghante (2 Din)</strong> {form.expectedSettlementDate ? `— Expected: ${formatDate(form.expectedSettlementDate)}` : ''}</span>
            </div>
          )}
          {form.claimMode?.includes('Reimbursement') && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: '#7c3aed', background: '#f5f3ff', padding: '6px 10px', borderRadius: 6, border: '1px solid #ddd6fe', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>💰 <strong>TAT: 7–15 Din</strong> {form.expectedSettlementDate ? `— Expected: ${formatDate(form.expectedSettlementDate)}` : ''}</span>
            </div>
          )}
        </div>
        <div className="form-group">
          <label className="form-label">FIR Required?</label>
          <Select className="form-select" value={form.firRequired} onChange={e => set('firRequired', e.target.value)}>
            <option value="No">No</option>
            <option value="Yes">Yes</option>
          </Select>
        </div>
      </div>

      <div className="form-section-header">
        <div className="form-section-icon"><FileText size={18} strokeWidth={2.2} /></div>
        <div className="form-section-title">Claim Documents & Evidence</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 8 }}>
        <div className="form-group">
          <label className="form-label">Accident Photos</label>
          <FileUpload value={form.accidentPhotos} onChange={v => set('accidentPhotos', v)} accept="image/*" label="Upload Accident Photos" id="accident-photos" />
        </div>
        {form.firRequired === 'Yes' && (
          <div className="form-group">
            <label className="form-label">FIR Copy</label>
            <FileUpload value={form.firCopy} onChange={v => set('firCopy', v)} accept="image/*,.pdf" label="Upload FIR Copy" id="fir-copy" />
          </div>
        )}
        <div className="form-group">
          <label className="form-label">Police Report</label>
          <FileUpload value={form.policeReport} onChange={v => set('policeReport', v)} accept="image/*,.pdf" label="Upload Police Report" id="police-report" />
        </div>
        <div className="form-group">
          <label className="form-label">Other Documents</label>
          <FileUpload value={form.otherDocuments} onChange={v => set('otherDocuments', v)} accept="image/*,.pdf" label="Upload Other Documents" id="other-docs" />
        </div>
      </div>

      <div className="form-group" style={{ marginTop: 14 }}>
        <label className="form-label">Remarks</label>
        <textarea className="form-textarea" rows={2} value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Any additional notes or remarks..." style={{ resize: 'vertical' }} />
      </div>

      <div className="modal-footer" style={{ padding: '20px 0 0' }}>
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <><span className="spinner" style={{ width: 14, height: 14 }} /> Saving...</> : isEdit ? 'Update Claim' : 'Register Claim'}
        </button>
      </div>
    </form>
  );
};

// ─── ACTION PROCESS FORM MODAL (For 3-Stage Workflow) ───────────────────────────
const ClaimProcessForm = ({ claim, targetStage, repairs = [], cars = [], deliveries = [], onClose, onSaved }) => {
  const matchedRepair = repairs?.find(r => r.repairNo === claim.repairNo);
  const matchedDelivery = deliveries?.find(d => d.repairNo && d.repairNo === claim.repairNo);
  const repairBillAmount = matchedDelivery?.billAmount || matchedRepair?.billAmount || '';
  const garageName = matchedDelivery?.garageName || matchedRepair?.garageName || matchedRepair?.garage || '';
  const cashless = isCashlessClaim(claim);
  const matchedCar = cars?.find(c => 
    (claim.vehicleId && c.vehicleId === claim.vehicleId) || 
    (matchedRepair?.vehicleId && c.vehicleId === matchedRepair.vehicleId) || 
    (claim.vehicleName && c.carName && c.carName.toLowerCase() === claim.vehicleName.toLowerCase())
  );
  const displayReason = claim.reasonForRepair || claim.accidentReason || matchedRepair?.reasonForRepair || '';
  const displayDept = claim.department || matchedRepair?.department || '';
  const baseAccDate = claim.dateOfAccident || matchedRepair?.dateOfAccident || today();
  const initialType = claim.typeOfClaim || 'Own Damage';
  const initialMode = (claim.claimMode && (claim.claimMode.includes('Cashless') || claim.claimMode.includes('Reimbursement')))
    ? claim.claimMode
    : 'Cashless Claim (Network Garage)';
  const resolvedRegNo = claim.registrationNo || matchedRepair?.registrationNo || matchedCar?.registrationNo || '';
  const resolvedDriverName = claim.driverName || matchedRepair?.whoTakingCar || matchedRepair?.driverName || '';
  const resolvedDriverMobile = claim.driverMobileNo || matchedRepair?.driverMobileNo || '';
  const resolvedTimeOfAccident = claim.timeOfAccident || matchedRepair?.timeOfAccident || '';
  const resolvedAccidentLocation = claim.accidentLocation || '';

  const isExpValid = claim.expectedSettlementDate && /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(claim.expectedSettlementDate);
  const isExpSameAsAccident = isExpValid && (
    formatDate(claim.expectedSettlementDate) === formatDate(baseAccDate) ||
    toInputDate(claim.expectedSettlementDate) === toInputDate(baseAccDate)
  );
  const defaultExpDate = (isExpValid && !isExpSameAsAccident)
    ? claim.expectedSettlementDate
    : calculateExpectedSettlementDate(baseAccDate, initialMode);

  const effectiveStage = targetStage || (
    !isStage1Completed(claim) ? 'incident' :
    !isStage2Completed(claim) ? 'process' :
    !isStage3Completed(claim) ? 'settlement' :
    'received'
  );
  // Stage 4 payout mode defaults from the claim mode chosen in Claim of Accident
  const defaultPayoutMode = cashless ? 'Direct to Network Garage (Cashless)' : 'Bank Transfer (NEFT/RTGS)';
  const initialPayoutMode = (!cashless && claim.settlementPaymentMode === 'Direct to Network Garage (Cashless)')
    ? defaultPayoutMode
    : (claim.settlementPaymentMode || defaultPayoutMode);

  const [form, setForm] = useState({
    // Incident Details
    registrationNo: resolvedRegNo,
    dateOfAccident: claim.dateOfAccident || matchedRepair?.dateOfAccident || today(),
    timeOfAccident: resolvedTimeOfAccident,
    accidentLocation: resolvedAccidentLocation,
    accidentReason: claim.accidentReason || displayReason,
    reasonForRepair: claim.reasonForRepair || displayReason,
    department: claim.department || displayDept,
    driverName: resolvedDriverName,
    driverMobileNo: resolvedDriverMobile,
    // Policy & Insurance
    insuranceCompany: claim.insuranceCompany || '',
    policyNo: claim.policyNo || '',
    policyValidity: claim.policyValidity || '',
    estimatedClaimAmount: claim.estimatedClaimAmount || '',
    typeOfClaim: initialType,
    claimMode: initialMode,
    expectedSettlementDate: defaultExpDate,
    firRequired: claim.firRequired || 'No',
    // Survey & Process
    claimIntimatedDate: claim.claimIntimatedDate || today(),
    claimIntimationNo: claim.claimIntimationNo || '',
    surveyorName: claim.surveyorName || '',
    surveyorMobileNo: claim.surveyorMobileNo || '',
    surveyDate: claim.surveyDate || '',
    surveyStatus: claim.surveyStatus || (effectiveStage === 'process' ? 'Survey In Progress' : 'Pending'),
    surveyAssessmentNotes: claim.surveyAssessmentNotes || '',
    // Settlement
    claimStatus: claim.claimStatus && claim.claimStatus !== 'Settled' ? claim.claimStatus : (effectiveStage === 'settlement' ? 'Settled' : 'Claim Under Process'),
    claimApprovedAmount: claim.claimApprovedAmount || claim.estimatedClaimAmount || '',
    claimRejectedReason: claim.claimRejectedReason || '',
    claimSettlementDate: claim.claimSettlementDate || (effectiveStage === 'settlement' ? today() : ''),
    settlementPaymentMode: initialPayoutMode,
    settlementRefNo: claim.settlementRefNo || '',
    // Stage 4: Claim Amount Received
    claimReceivedDate: claim.claimReceivedDate || (effectiveStage === 'received' ? today() : ''),
    claimReceivedAmount: claim.claimReceivedAmount || (effectiveStage === 'received' ? (claim.claimApprovedAmount || '') : ''),
    deductionReason: claim.deductionReason || '',
    receivedAccount: claim.receivedAccount || (cashless ? garageName : ''),
    claimReceiptRemarks: claim.claimReceiptRemarks || '',
    surveyRemarks: claim.surveyRemarks || claim.surveyAssessmentRemarks || claim.remarks || '',
    settlementRemarks: claim.settlementRemarks || '',
    remarks: claim.remarks || '',
    // Documents
    accidentPhotos: claim.accidentPhotos || null,
    firCopy: claim.firCopy || null,
    policeReport: claim.policeReport || null,
    otherDocuments: claim.otherDocuments || null,
    paymentReceipt: claim.paymentReceipt || null,
  });

  const [saving, setSaving] = useState(false);
  const set = (field, val) => setForm(f => ({ ...f, [field]: val }));

  // Stage 4 amounts: deduction = approved − received; company share (cashless) = repair bill − insurer paid
  const receiptCalc = (() => {
    const approved = Number(form.claimApprovedAmount || claim.claimApprovedAmount || 0);
    const received = Number(form.claimReceivedAmount || 0);
    const bill = Number(repairBillAmount || 0);
    return {
      approved,
      received,
      bill,
      deduction: approved > 0 && received > 0 ? Math.max(0, approved - received) : '',
      companyShare: bill > 0 && received > 0 ? Math.max(0, bill - received) : '',
    };
  })();

  useEffect(() => {
    const fetchInsuranceDetails = async () => {
      if (!form.insuranceCompany) {
        try {
          const insList = await getInsurance();
          const vehId = claim.vehicleId;
          const matched = insList.find(i => 
            (vehId && i.vehicleId === vehId) || 
            (claim.vehicleName && i.carName && i.carName.toLowerCase() === claim.vehicleName.toLowerCase())
          );
          if (matched) {
            setForm(f => ({
              ...f,
              insuranceCompany: f.insuranceCompany || matched.nameOfCompany || matched.insuranceCompany || '',
              policyNo: f.policyNo || matched.tpPolicyNo || matched.policyNo || '',
              policyValidity: f.policyValidity || matched.odEndDate || matched.tpEndDate || ''
            }));
          }
        } catch (e) {
          console.warn('Could not auto-fetch insurance in ClaimProcessForm:', e);
        }
      }
    };
    fetchInsuranceDetails();
  }, [claim.vehicleId, claim.vehicleName]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.insuranceCompany || !form.insuranceCompany.trim()) {
      toast.error('Insurance Company is required');
      return;
    }
    if (effectiveStage === 'incident' && (!form.estimatedClaimAmount || String(form.estimatedClaimAmount).trim() === '')) {
      toast.error('Est. Amount is required');
      return;
    }
    if (effectiveStage === 'settlement' && form.claimStatus === 'Rejected' && !form.claimRejectedReason?.trim()) {
      toast.error('Please enter Rejection Reason');
      return;
    }
    if (effectiveStage === 'received') {
      if (!form.claimReceivedDate) {
        toast.error(cashless ? 'Enter the date insurance paid the garage' : 'Enter the date the claim amount was received');
        return;
      }
      if (!(Number(form.claimReceivedAmount) > 0)) {
        toast.error('Enter the claim amount received');
        return;
      }
    }
    setSaving(true);
    try {
      const processedForm = { ...form };
      const docFields = [
        { key: 'accidentPhotos', name: `${claim.claimNo}_AccidentPhotos` },
        { key: 'policeReport', name: `${claim.claimNo}_PoliceReport` },
        { key: 'firCopy', name: `${claim.claimNo}_FIRCopy` },
        { key: 'otherDocuments', name: `${claim.claimNo}_OtherDoc` },
        { key: 'paymentReceipt', name: `${claim.claimNo}_PaymentReceipt` },
      ];

      for (const df of docFields) {
        let docVal = processedForm[df.key];
        if (docVal && typeof docVal === 'object' && docVal.url) {
          if (typeof docVal.url === 'string' && docVal.url.startsWith('data:')) {
            const driveUrl = await uploadFileToDrive(docVal.url, df.name, docVal.type);
            processedForm[df.key] = driveUrl || docVal.url;
          } else {
            processedForm[df.key] = docVal.url;
          }
        }
      }

      if (effectiveStage === 'incident') {
        processedForm.stage1Completed = true;
        processedForm.stage1CompletedAt = today();
        processedForm.stage2Completed = false;
        processedForm.stage3Completed = false;
        processedForm.claimSettlementDate = '';
        processedForm.surveyStatus = processedForm.surveyStatus || 'Pending';
        processedForm.expectedSettlementDate = form.expectedSettlementDate || calculateExpectedSettlementDate(form.dateOfAccident || today(), form.claimMode);
        processedForm.reasonForRepair = form.reasonForRepair || displayReason;
        processedForm.department = form.department || displayDept;
        if (!processedForm.claimStatus || processedForm.claimStatus === 'Claim Not Intimated') {
          processedForm.claimStatus = 'Claim Under Process';
        }
      } else if (effectiveStage === 'process') {
        processedForm.stage1Completed = true;
        processedForm.stage2Completed = true;
        processedForm.stage2CompletedAt = today();
        processedForm.surveyStatus = 'Completed';
        if (!processedForm.claimStatus || processedForm.claimStatus === 'Claim Intimated' || processedForm.claimStatus === 'Claim Not Intimated') {
          processedForm.claimStatus = 'Approved';
        }
      } else if (effectiveStage === 'settlement') {
        processedForm.stage1Completed = true;
        processedForm.stage2Completed = true;
        processedForm.stage3Completed = true;
        processedForm.stage3CompletedAt = today();
        processedForm.claimSettlementDate = form.claimSettlementDate || today();
        processedForm.claimApprovedAmount = form.claimApprovedAmount || form.estimatedClaimAmount || '';
        processedForm.settlementPaymentMode = form.settlementPaymentMode || 'Direct to Network Garage (Cashless)';
        processedForm.settlementRefNo = form.settlementRefNo || '';
        processedForm.settlementRemarks = form.settlementRemarks || '';
        processedForm.claimFinalStatus = form.claimStatus || 'Settled';
        if (!processedForm.claimStatus || processedForm.claimStatus !== 'Rejected') {
          processedForm.claimStatus = 'Settled';
        }
      } else if (effectiveStage === 'received') {
        processedForm.stage1Completed = true;
        processedForm.stage2Completed = true;
        processedForm.stage3Completed = true;
        processedForm.stage4Completed = true;
        processedForm.stage4CompletedAt = today();
        processedForm.claimDeductionAmount = receiptCalc.deduction;
        processedForm.companyShareAmount = receiptCalc.companyShare;
        processedForm.claimReceiptStatus = cashless ? 'Paid to Garage by Insurer' : 'Received in Company Account';
        processedForm.claimFinalStatus = 'Settled (Approved & Paid)';
      }

      await processAccidentClaim(claim.claimNo, processedForm);

      if (effectiveStage === 'incident') {
        toast.success(`Claim ${claim.claimNo} completed in Claim of Accident! Moved to Process of Claim Pending.`);
      } else if (effectiveStage === 'process') {
        toast.success(`Process of Claim completed for ${claim.claimNo}! Moved to Claim Settlement Pending.`);
      } else if (effectiveStage === 'settlement') {
        toast.success(form.claimStatus === 'Rejected'
          ? `Claim ${claim.claimNo} marked as rejected and closed.`
          : `Claim ${claim.claimNo} approved! Moved to Claim Amount Received Pending.`);
      } else {
        toast.success(`Claim amount for ${claim.claimNo} recorded. Claim closed!`);
      }

      onSaved(effectiveStage, form.claimStatus);
    } catch (err) {
      toast.error(err.message || 'Failed to update claim');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ position: 'relative' }}>
      <LoadingOverlay isVisible={saving} />

      {/* Workflow Stepper in Modal */}
      <div className="claim-form-stepper" style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 16px', background: '#f8fafc', borderRadius: 12,
        border: '1px solid #e2e8f0', marginBottom: 18
      }}>
        {[
          { key: 'incident', num: '1', title: 'Claim of Accident', done: isStage1Completed(claim), active: effectiveStage === 'incident' },
          { key: 'process', num: '2', title: 'Process of Claim', done: isStage2Completed(claim), active: effectiveStage === 'process' },
          { key: 'settlement', num: '3', title: 'Claim Settlement', done: isStage3Completed(claim), active: effectiveStage === 'settlement' },
          { key: 'received', num: '4', title: 'Amount Received', done: isStage4Completed(claim), active: effectiveStage === 'received' },
        ].map((step, idx) => (
          <div key={step.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 24, height: 24, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, fontWeight: 800,
              background: step.done ? '#059669' : step.active ? (effectiveStage === 'incident' ? '#ea580c' : effectiveStage === 'process' ? '#0284c7' : effectiveStage === 'received' ? '#7c3aed' : '#059669') : '#e2e8f0',
              color: step.done || step.active ? '#ffffff' : '#64748b'
            }}>
              {step.done ? '✓' : step.num}
            </div>
            <span style={{
              fontSize: 12.5,
              fontWeight: step.active ? 800 : step.done ? 600 : 500,
              color: step.active ? (effectiveStage === 'incident' ? '#ea580c' : effectiveStage === 'process' ? '#0284c7' : effectiveStage === 'received' ? '#7c3aed' : '#059669') : step.done ? '#059669' : '#64748b'
            }}>
              {step.title}
            </span>
            {idx < 3 && <span style={{ color: '#cbd5e1', margin: '0 4px' }}>→</span>}
          </div>
        ))}
      </div>

      {/* Claim Summary Card */}
      <div style={{
        padding: '12px 16px',
        background: effectiveStage === 'incident' ? '#fff7ed' : effectiveStage === 'process' ? '#f0f9ff' : effectiveStage === 'received' ? '#f5f3ff' : '#ecfdf5',
        borderRadius: 12,
        border: effectiveStage === 'incident' ? '1.5px solid #fed7aa' : effectiveStage === 'process' ? '1.5px solid #bae6fd' : effectiveStage === 'received' ? '1.5px solid #ddd6fe' : '1.5px solid #a7f3d0',
        marginBottom: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div>
          <div style={{
            fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5,
            color: effectiveStage === 'incident' ? '#c2410c' : effectiveStage === 'process' ? '#0369a1' : effectiveStage === 'received' ? '#6d28d9' : '#047857'
          }}>
            {effectiveStage === 'incident' ? 'Step 1: Claim of Accident Verification & Intimation' : effectiveStage === 'process' ? 'Step 2: Process of Claim & Surveyor Inspection' : effectiveStage === 'received' ? `Step 4: Claim Amount Received (${cashless ? 'Cashless' : 'Reimbursement'})` : 'Step 3: Final Claim Settlement & Approval'}
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>
            <span style={{ color: '#ea580c', fontFamily: 'monospace' }}>{claim.claimNo}</span> — {claim.vehicleName}
          </div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>Repair No: <strong style={{ color: '#059669', fontFamily: 'monospace' }}>{claim.repairNo}</strong></span>
            <span>Vehicle ID: <strong>{claim.vehicleId || matchedRepair?.vehicleId || '—'}</strong></span>
            {displayDept && <span>Department: <strong style={{ color: '#0f172a' }}>{displayDept}</strong></span>}
            {displayReason && <span>Reason For Repair: <strong style={{ color: '#334155' }}>{displayReason}</strong></span>}
          </div>
        </div>
      </div>

      {/* STAGE 1 FIELDS: CLAIM OF ACCIDENT */}
      {effectiveStage === 'incident' && (
        <>
          <div className="form-section-header">
            <div className="form-section-icon"><AlertTriangle size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">1. Incident Information</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Registration No.</label>
              <input
                className="form-input"
                value={form.registrationNo || resolvedRegNo || '—'}
                readOnly
                style={{ background: '#f8fafc', fontWeight: 800, color: '#059669', letterSpacing: 0.5 }}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Date of Accident <span className="required">*</span></label>
              <input
                type="date"
                className="form-input"
                value={toInputDate(form.dateOfAccident) || form.dateOfAccident}
                onChange={e => {
                  const d = e.target.value;
                  const exp = calculateExpectedSettlementDate(d, form.claimMode || 'Cashless Claim (Network Garage)');
                  setForm(f => ({ ...f, dateOfAccident: d, expectedSettlementDate: exp }));
                }}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Time of Accident</label>
              <input type="time" className="form-input" value={form.timeOfAccident} onChange={e => set('timeOfAccident', e.target.value)} />
            </div>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Accident Location</label>
              <input className="form-input" value={form.accidentLocation} onChange={e => set('accidentLocation', e.target.value)} placeholder="e.g. NH-48 near Toll Plaza" />
            </div>
            <div className="form-group">
              <label className="form-label">Driver Name</label>
              <input className="form-input" value={form.driverName} onChange={e => set('driverName', e.target.value)} placeholder="Driver at the time of accident" />
            </div>
            <div className="form-group">
              <label className="form-label">Driver Mobile</label>
              <input className="form-input" value={form.driverMobileNo} onChange={e => set('driverMobileNo', e.target.value)} placeholder="Driver phone number" />
            </div>
          </div>

          {/* 2. Insurance Claim Details Card (from user design) */}
          <div
            style={{
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              borderRadius: 12,
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              marginBottom: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottom: '1px solid #e2e8f0' }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: '#ecfdf5',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Shield size={16} strokeWidth={2.2} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                Insurance Claim Details
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  Insurance Company <span className="required">*</span>
                </label>
                <input
                  className="form-input"
                  value={form.insuranceCompany || ''}
                  onChange={e => set('insuranceCompany', e.target.value)}
                  placeholder="Enter insurance company name"
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  Est. Amount <span className="required">*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="number"
                    className="form-input"
                    value={form.estimatedClaimAmount || ''}
                    onChange={e => set('estimatedClaimAmount', e.target.value)}
                    placeholder="Enter amount"
                    style={{ paddingLeft: 28 }}
                    required
                  />
                  <span
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#64748b',
                      fontWeight: 600,
                      fontSize: 14,
                      pointerEvents: 'none'
                    }}
                  >
                    ₹
                  </span>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Type Of Claim</label>
                <Select
                  className="form-select"
                  value={form.typeOfClaim || 'Own Damage'}
                  onChange={e => set('typeOfClaim', e.target.value)}
                >
                  {CLAIM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Claim Settlement Mode</label>
                <Select
                  className="form-select"
                  value={form.claimMode || 'Cashless Claim (Network Garage)'}
                  onChange={e => {
                    const val = e.target.value;
                    const baseD = form.dateOfAccident || today();
                    const expD = calculateExpectedSettlementDate(baseD, val);
                    setForm(f => ({
                      ...f,
                      claimMode: val,
                      expectedSettlementDate: expD
                    }));
                  }}
                >
                  {CLAIM_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </Select>
                {form.claimMode?.includes('Cashless') && (
                  <div style={{ marginTop: 5, fontSize: 11.5, color: '#0284c7', background: '#f0f9ff', padding: '4px 8px', borderRadius: 6, border: '1px solid #bae6fd', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>⚡ <strong>TAT: 24–48 Ghante (2 Din)</strong></span>
                  </div>
                )}
                {form.claimMode?.includes('Reimbursement') && (
                  <div style={{ marginTop: 5, fontSize: 11.5, color: '#7c3aed', background: '#f5f3ff', padding: '4px 8px', borderRadius: 6, border: '1px solid #ddd6fe', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>💰 <strong>TAT: 7–15 Din</strong></span>
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Expected Settlement</label>
                <input
                  type="date"
                  className="form-input"
                  value={toInputDate(form.expectedSettlementDate) || form.expectedSettlementDate || ''}
                  onChange={e => set('expectedSettlementDate', e.target.value)}
                />
                {form.expectedSettlementDate && (
                  <div style={{ marginTop: 4, fontSize: 11.5, color: '#059669', fontWeight: 600 }}>
                    Settlement Date: {formatDate(form.expectedSettlementDate)}
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Policy No.</label>
                <input
                  className="form-input"
                  value={form.policyNo || ''}
                  onChange={e => set('policyNo', e.target.value)}
                  placeholder="Enter policy number"
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Policy Validity</label>
                <input
                  type="date"
                  className="form-input"
                  value={toInputDate(form.policyValidity) || form.policyValidity || ''}
                  onChange={e => set('policyValidity', e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">FIR Required?</label>
                <Select
                  className="form-select"
                  value={form.firRequired || 'No'}
                  onChange={e => set('firRequired', e.target.value)}
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </Select>
              </div>
            </div>
          </div>

          <div className="form-section-header">
            <div className="form-section-icon"><FileText size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">3. Photos & Incident Evidence</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div className="form-group">
              <label className="form-label">Accident Photos</label>
              <FileUpload value={form.accidentPhotos} onChange={v => set('accidentPhotos', v)} accept="image/*" label="Upload Accident Photos" id="action-accident-photos" />
            </div>
            {form.firRequired === 'Yes' && (
              <div className="form-group">
                <label className="form-label">FIR Copy</label>
                <FileUpload value={form.firCopy} onChange={v => set('firCopy', v)} accept="image/*,.pdf" label="Upload FIR Copy" id="action-fir-copy" />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Police Report</label>
              <FileUpload value={form.policeReport} onChange={v => set('policeReport', v)} accept="image/*,.pdf" label="Upload Police Report" id="action-police-report" />
            </div>
            <div className="form-group">
              <label className="form-label">Other Documents</label>
              <FileUpload value={form.otherDocuments} onChange={v => set('otherDocuments', v)} accept="image/*,.pdf" label="Upload Other Documents" id="action-other-docs" />
            </div>
          </div>
        </>
      )}

      {/* STAGE 2 FIELDS: PROCESS OF CLAIM */}
      {effectiveStage === 'process' && (
        <>
          <div className="form-section-header">
            <div className="form-section-icon"><Clock size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">1. Claim Intimation & Surveyor Appointment</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
            <div className="form-group">
              <label className="form-label">Claim Intimated Date <span className="required">*</span></label>
              <input type="date" className="form-input" value={toInputDate(form.claimIntimatedDate) || form.claimIntimatedDate} onChange={e => set('claimIntimatedDate', e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Claim Intimation No. / Ticket</label>
              <input className="form-input" value={form.claimIntimationNo} onChange={e => set('claimIntimationNo', e.target.value)} placeholder="Insurance intimation reference" />
            </div>
            <div className="form-group">
              <label className="form-label">Surveyor Name</label>
              <input className="form-input" value={form.surveyorName} onChange={e => set('surveyorName', e.target.value)} placeholder="Assigned surveyor name" />
            </div>
            <div className="form-group">
              <label className="form-label">Surveyor Mobile No.</label>
              <input className="form-input" value={form.surveyorMobileNo} onChange={e => set('surveyorMobileNo', e.target.value)} placeholder="Surveyor contact" />
            </div>
            <div className="form-group">
              <label className="form-label">Survey Date</label>
              <input type="date" className="form-input" value={toInputDate(form.surveyDate) || form.surveyDate} onChange={e => set('surveyDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Survey Status <span className="required">*</span></label>
              <Select className="form-select" value={form.surveyStatus} onChange={e => set('surveyStatus', e.target.value)} style={{ fontWeight: 700 }}>
                {SURVEY_STATUS.map(s => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>
            <div className="form-group">
              <label className="form-label">
                Expected Settlement Date
                {form.claimMode?.includes('Cashless') && <span style={{ color: '#0284c7', fontSize: 11, marginLeft: 6 }}>(24–48h TAT)</span>}
                {form.claimMode?.includes('Reimbursement') && <span style={{ color: '#7c3aed', fontSize: 11, marginLeft: 6 }}>(7–15 Din TAT)</span>}
              </label>
              <input type="date" className="form-input" value={toInputDate(form.expectedSettlementDate) || form.expectedSettlementDate} onChange={e => set('expectedSettlementDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Claim Current Status</label>
              <Select className="form-select" value={form.claimStatus} onChange={e => set('claimStatus', e.target.value)}>
                {CLAIM_STATUS_STEPS.map(s => <option key={s} value={s}>{s}</option>)}
                <option value="Rejected">Rejected</option>
              </Select>
            </div>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Survey Assessment & Inspection Remarks</label>
              <textarea className="form-textarea" rows={2} value={form.surveyRemarks} onChange={e => { set('surveyRemarks', e.target.value); set('remarks', e.target.value); }} placeholder="Surveyor notes, parts verified, approval updates..." style={{ resize: 'vertical' }} />
            </div>
          </div>

          <div className="form-section-header">
            <div className="form-section-icon"><FileText size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">2. Survey Documents & Reports</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div className="form-group">
              <label className="form-label">Survey Report / Documents</label>
              <FileUpload value={form.otherDocuments} onChange={v => set('otherDocuments', v)} accept="image/*,.pdf" label="Upload Survey Report" id="action-survey-doc" />
            </div>
            <div className="form-group">
              <label className="form-label">Accident Photos</label>
              <FileUpload value={form.accidentPhotos} onChange={v => set('accidentPhotos', v)} accept="image/*" label="Update Photos" id="action-accident-photos-2" />
            </div>
          </div>
        </>
      )}

      {/* STAGE 3 FIELDS: CLAIM SETTLEMENT */}
      {effectiveStage === 'settlement' && (
        <>
          <div className="form-section-header">
            <div className="form-section-icon"><CheckCircle2 size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">1. Final Settlement & Approval</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
            <div className="form-group">
              <label className="form-label">Estimated Claim Amount</label>
              <div style={{ padding: '9px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', fontWeight: 700, color: '#475569' }}>
                ₹{Number(form.estimatedClaimAmount || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Final Approved Claim Amount (₹) <span className="required">*</span></label>
              <input
                type="number"
                className="form-input"
                value={form.claimApprovedAmount}
                onChange={e => set('claimApprovedAmount', e.target.value)}
                placeholder="₹ Final Approved Amount"
                style={{ borderColor: '#059669', background: '#ecfdf5', fontWeight: 800, fontSize: 15 }}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Claim Approval / Settlement Date <span className="required">*</span></label>
              <input
                type="date"
                className="form-input"
                value={toInputDate(form.claimSettlementDate) || form.claimSettlementDate}
                onChange={e => set('claimSettlementDate', e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Claim Final Status <span className="required">*</span></label>
              <Select className="form-select" value={form.claimStatus} onChange={e => set('claimStatus', e.target.value)} style={{ fontWeight: 800 }}>
                <option value="Settled">Settled (Approved)</option>
                <option value="Rejected">Rejected</option>
              </Select>
            </div>
            {form.claimStatus === 'Rejected' && (
              <div className="form-group" style={{ gridColumn: '1/-1' }}>
                <label className="form-label">Rejection Reason <span className="required">*</span></label>
                <textarea className="form-textarea" rows={2} value={form.claimRejectedReason} onChange={e => set('claimRejectedReason', e.target.value)} placeholder="Reason for claim rejection..." required style={{ resize: 'vertical' }} />
              </div>
            )}
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Settlement Closure Remarks</label>
              <textarea className="form-textarea" rows={2} value={form.settlementRemarks} onChange={e => set('settlementRemarks', e.target.value)} placeholder="Approval notes from insurer..." style={{ resize: 'vertical' }} />
            </div>
            {form.claimStatus !== 'Rejected' && (
              <div style={{ gridColumn: '1/-1', fontSize: 12.5, color: '#6d28d9', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, padding: '8px 12px' }}>
                After approval this claim moves to <strong>Step 4: Claim Amount Received</strong>, where you record when and how much money was paid.
              </div>
            )}
          </div>
        </>
      )}

      {/* STAGE 4 FIELDS: CLAIM AMOUNT RECEIVED (Cashless / Reimbursement from Claim of Accident) */}
      {effectiveStage === 'received' && (
        <>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16
          }}>
            {[
              ['Claim Mode', cashless ? '⚡ Cashless (Network Garage)' : '💰 Reimbursement'],
              ['Approved Amount', receiptCalc.approved ? `₹${receiptCalc.approved.toLocaleString('en-IN')}` : '—'],
              ['Approved On', formatDate(claim.claimSettlementDate) || '—'],
              ['Repair Bill', receiptCalc.bill ? `₹${receiptCalc.bill.toLocaleString('en-IN')}` : '—'],
            ].map(([l, v]) => (
              <div key={l} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px' }}>
                <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{l}</div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{v}</div>
              </div>
            ))}
          </div>

          <div className="form-section-header">
            <div className="form-section-icon"><BanknoteArrowDown size={17} strokeWidth={2.2} /></div>
            <div className="form-section-title">
              {cashless ? '1. Insurer Payment to Garage (Cashless)' : '1. Claim Amount Received in Company Account (Reimbursement)'}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
            <div className="form-group">
              <label className="form-label">
                {cashless ? 'Insurer Paid Garage On' : 'Claim Amount Received Date'} <span className="required">*</span>
              </label>
              <input type="date" className="form-input" value={toInputDate(form.claimReceivedDate) || form.claimReceivedDate} onChange={e => set('claimReceivedDate', e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">
                {cashless ? 'Amount Paid by Insurer to Garage (₹)' : 'Amount Received (₹)'} <span className="required">*</span>
              </label>
              <input type="number" min="0" step="0.01" className="form-input" value={form.claimReceivedAmount} onChange={e => set('claimReceivedAmount', e.target.value)}
                placeholder="₹ Amount" style={{ borderColor: '#7c3aed', background: '#f5f3ff', fontWeight: 800, fontSize: 15 }} required />
            </div>
            <div className="form-group">
              <label className="form-label">Deduction (Approved − Received)</label>
              <div style={{ padding: '9px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', fontWeight: 800, color: receiptCalc.deduction > 0 ? '#dc2626' : '#475569' }}>
                {receiptCalc.deduction !== '' ? `₹${Number(receiptCalc.deduction).toLocaleString('en-IN')}` : '—'}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Deduction Reason</label>
              <input className="form-input" value={form.deductionReason} onChange={e => set('deductionReason', e.target.value)} placeholder="Depreciation / Compulsory excess / Salvage..." />
            </div>
            {cashless && (
              <div className="form-group">
                <label className="form-label">Paid To (Garage)</label>
                <input className="form-input" value={form.receivedAccount} onChange={e => set('receivedAccount', e.target.value)} placeholder="Network garage name" />
              </div>
            )}
            {cashless && (
              <div className="form-group">
                <label className="form-label">Company Share to Pay Garage (Bill − Insurer Paid)</label>
                <div style={{ padding: '9px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', fontWeight: 800, color: '#0f172a' }}>
                  {receiptCalc.companyShare !== '' ? `₹${Number(receiptCalc.companyShare).toLocaleString('en-IN')}` : (receiptCalc.bill ? '—' : 'Repair bill not found')}
                </div>
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Settlement / Payout Mode</label>
              <Select className="form-select" value={form.settlementPaymentMode} onChange={e => set('settlementPaymentMode', e.target.value)}>
                <option value="Direct to Network Garage (Cashless)">Direct to Network Garage (Cashless)</option>
                <option value="Bank Transfer (NEFT/RTGS)">Bank Transfer (NEFT/RTGS)</option>
                <option value="Cheque / Draft">Cheque / Draft</option>
              </Select>
            </div>
            <div className="form-group">
              <label className="form-label">Payment Ref. / UTR / Cheque No.</label>
              <input className="form-input" value={form.settlementRefNo} onChange={e => set('settlementRefNo', e.target.value)} placeholder="Transaction / UTR / Cheque No." />
            </div>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Payment Proof Upload</label>
              <FileUpload
                value={form.paymentReceipt}
                onChange={v => set('paymentReceipt', v)}
                accept="image/*,.pdf"
                label={cashless ? 'Upload Insurer Payment Advice / Garage Receipt' : 'Upload Bank Statement / Cheque Copy / UTR Screenshot'}
                id="action-payment-receipt"
              />
            </div>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">Remarks</label>
              <textarea className="form-textarea" rows={2} value={form.claimReceiptRemarks} onChange={e => set('claimReceiptRemarks', e.target.value)} placeholder="Any notes about the payment received..." style={{ resize: 'vertical' }} />
            </div>
          </div>
        </>
      )}

      {/* Modal Actions */}
      <div className="modal-footer" style={{ padding: '16px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Cancel</button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={saving}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 22px', fontWeight: 800, fontSize: 13.5,
            background: effectiveStage === 'incident' ? '#ea580c' : effectiveStage === 'process' ? '#0284c7' : effectiveStage === 'received' ? '#7c3aed' : '#059669',
            borderColor: 'transparent'
          }}
        >
          {saving ? (
            <><span className="spinner" style={{ width: 14, height: 14 }} /> Submitting...</>
          ) : (
            'Submit'
          )}
        </button>
      </div>
    </form>
  );
};

const ClaimStatusStepper = ({ status }) => {
  const steps = [...CLAIM_STATUS_STEPS];
  const currentIdx = steps.indexOf(status);
  const isRejected = status === 'Rejected';
  return (
    <div style={{ display: 'flex', gap: 0, overflowX: 'auto', padding: '12px 0' }}>
      {steps.map((step, idx) => {
        const done = idx < currentIdx;
        const active = idx === currentIdx;
        return (
          <div key={step} style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <div style={{
                width: 30, height: 30, borderRadius: '50%', border: '2px solid',
                borderColor: done ? '#059669' : active ? (isRejected ? '#ef4444' : '#059669') : '#e2e8f0',
                background: done ? '#ecfdf5' : active ? (isRejected ? '#fee2e2' : '#059669') : '#ffffff',
                color: done ? '#059669' : active ? (isRejected ? '#dc2626' : '#ffffff') : '#94a3b8',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800,
                flexShrink: 0, transition: 'all 0.25s'
              }}>
                {done ? '✓' : idx + 1}
              </div>
              <div style={{ fontSize: 10.5, color: done ? '#059669' : active ? '#0f172a' : '#94a3b8', textAlign: 'center', width: 75, lineHeight: 1.2, fontWeight: active ? 800 : 600 }}>
                {step}
              </div>
            </div>
            {idx < steps.length - 1 && (
              <div style={{ flex: 1, height: 2, background: done ? '#86efac' : '#e2e8f0', minWidth: 20, margin: '0 4px', marginBottom: 22 }} />
            )}
          </div>
        );
      })}
    </div>
  );
};

const AccidentClaims = ({ defaultStage }) => {
  const getFirmName = useFirmName();
  const location = useLocation();
  const navigate = useNavigate();
  const [claims, setClaims] = useState([]);
  const [repairs, setRepairs] = useState([]);
  const [cars, setCars] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);

  const getStageFromUrl = useCallback(() => {
    if (defaultStage) return defaultStage;
    if (location.pathname.includes('process-of-claim')) return 'process';
    if (location.pathname.includes('claim-amount-received')) return 'received';
    if (location.pathname.includes('claim-settlement')) return 'settlement';
    if (location.pathname.includes('claim-of-accident')) return 'incident';
    const params = new URLSearchParams(location.search);
    const stage = params.get('stage');
    if (stage === 'process' || stage === 'settlement' || stage === 'incident' || stage === 'received') return stage;
    return 'incident';
  }, [defaultStage, location.pathname, location.search]);

  const [activeStage, setActiveStage] = useState(getStageFromUrl); // 'incident' | 'process' | 'settlement' | 'received'
  const [statusTab, setStatusTab] = useState('pending'); // 'pending' | 'completed'
  const [modalStage, setModalStage] = useState('incident'); // 'incident' | 'process' | 'settlement'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // 'add' | 'edit' | 'view' | 'process'
  const [selected, setSelected] = useState(null);
  const [preselectedRepairNo, setPreselectedRepairNo] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      await syncPendingRepairClaims();
    } catch {
      // silent fallback
    }
    const [c, r, cr, dl] = await Promise.all([getClaims(), getRepairs(), getCars(), getDeliveries()]);
    setClaims(c || []);
    setRepairs(r || []);
    setCars(cr || []);
    setDeliveries(dl || []);
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    load();
    syncAllFromSheets(true).catch(() => {});
    const unsub = onStoreUpdate(() => {
      load(true);
    });
    return unsub;
  }, [load]);

  useEffect(() => {
    const stage = getStageFromUrl();
    setActiveStage(stage);
    setStatusTab('pending');
  }, [location.pathname, location.search, getStageFromUrl]);

  useEffect(() => {
    const repairNo = location.state?.preselectedRepairNo;
    const searchVal = location.state?.searchClaim;
    if (searchVal) {
      setSearch(searchVal);
      navigate(location.pathname, { replace: true, state: {} });
    } else if (repairNo) {
      setSelected(null);
      setPreselectedRepairNo(repairNo);
      setModal('add');
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  // Stage-specific Pending and Completed claims
  const { stagePendingClaims, stageCompletedClaims } = useMemo(() => {
    let pending = [];
    let completed = [];

    if (activeStage === 'incident') {
      pending = claims.filter(c => !isStage1Completed(c));
      completed = claims.filter(c => isStage1Completed(c));
    } else if (activeStage === 'process') {
      pending = claims.filter(c => isStage1Completed(c) && !isStage2Completed(c));
      completed = claims.filter(c => isStage2Completed(c));
    } else if (activeStage === 'settlement') {
      pending = claims.filter(c => isStage2Completed(c) && !isStage3Completed(c));
      completed = claims.filter(c => isStage3Completed(c));
    } else if (activeStage === 'received') {
      // Approved claims (Cashless + Reimbursement) waiting for the money to be recorded
      pending = claims.filter(c => isStage4Pending(c));
      completed = claims.filter(c => isStage4Completed(c));
    } else {
      // 'all' stage:
      pending = claims.filter(c => !isStage3Completed(c));
      completed = claims.filter(c => isStage3Completed(c));
    }

    return { stagePendingClaims: pending, stageCompletedClaims: completed };
  }, [claims, activeStage]);

  // Counts for Stage Workflow Selector Chips
  const stageCounts = useMemo(() => ({
    stage1Pending: claims.filter(c => !isStage1Completed(c)).length,
    stage1Completed: claims.filter(c => isStage1Completed(c)).length,
    stage2Pending: claims.filter(c => isStage1Completed(c) && !isStage2Completed(c)).length,
    stage2Completed: claims.filter(c => isStage2Completed(c)).length,
    stage3Pending: claims.filter(c => isStage2Completed(c) && !isStage3Completed(c)).length,
    stage3Completed: claims.filter(c => isStage3Completed(c)).length,
    allPending: claims.filter(c => !isStage3Completed(c)).length,
    allCompleted: claims.filter(c => isStage3Completed(c)).length,
  }), [claims]);

  const handleStageChange = (stage) => {
    setActiveStage(stage);
    setPage(1);
    setStatusFilter('');
    setStatusTab('pending');
    const targetUrl = stage === 'incident' 
      ? '/accident-claims/claim-of-accident' 
      : stage === 'process' 
      ? '/accident-claims/process-of-claim' 
      : stage === 'settlement' 
      ? '/accident-claims/claim-settlement' 
      : stage === 'received'
      ? '/accident-claims/claim-amount-received'
      : '/accident-claims';
    navigate(targetUrl, { replace: true });
  };

  const filterList = useCallback((list) => {
    return list.filter(c => {
      const q = search.toLowerCase();
      const matchedRepair = repairs.find(r => r.repairNo === c.repairNo);
      const vehId = (c.vehicleId || matchedRepair?.vehicleId || '').toLowerCase();
      const ins = (c.insuranceCompany || matchedRepair?.insuranceCompany || '').toLowerCase();
      const reason = (c.reasonForRepair || c.accidentReason || matchedRepair?.reasonForRepair || '').toLowerCase();
      const dept = (c.department || matchedRepair?.department || '').toLowerCase();
      const match = !q || c.claimNo?.toLowerCase().includes(q) || c.repairNo?.toLowerCase().includes(q) || c.vehicleName?.toLowerCase().includes(q) || vehId.includes(q) || ins.includes(q) || reason.includes(q) || dept.includes(q);
      const st = !statusFilter || c.claimStatus === statusFilter;
      return match && st;
    });
  }, [search, statusFilter, repairs]);

  const filteredPending = useMemo(() => filterList(stagePendingClaims), [filterList, stagePendingClaims]);
  const filteredCompleted = useMemo(() => filterList(stageCompletedClaims), [filterList, stageCompletedClaims]);

  const currentList = statusTab === 'completed' ? filteredCompleted : filteredPending;
  const totalPages = Math.ceil(currentList.length / ITEMS_PER_PAGE);
  const pagedList = currentList.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const openStageActionModal = (claim) => {
    setSelected(claim);
    const stg = activeStage !== 'all' ? activeStage : getClaimCurrentStage(claim);
    setModalStage(stg);
    setModal('process');
  };

  const handleDelete = async () => {
    if (!isAdmin) { toast.error('Only Admin can delete records.'); return; }
    setDeleting(true);
    try {
      await deleteClaim(deleteDialog.claimNo);
      toast.success('Claim deleted');
      setDeleteDialog(null);
      load();
    } catch (err) {
      toast.error(err.message || 'Failed');
    } finally { setDeleting(false); }
  };

  const processStatuses = ['Claim Intimated', 'Surveyor Appointed', 'Survey In Progress', 'Survey Completed', 'Documents Submitted', 'Claim Under Process', 'Approved'];
  const settlementStatuses = ['Settled', 'Rejected'];

  const { canEditPage, isAdmin } = useAuth();
  const canEdit = canEditPage(PAGE_KEYS.ACCIDENT_CLAIMS);

  /* ─────────────────────────────────────────────────────────────
     RENDER: PENDING CLAIMS TABLE
     Columns tailored for active stage with appropriate action button
     ───────────────────────────────────────────────────────────── */
  const renderPendingTable = (list) => (
    <table className="data-table">
      <thead>
        <tr>
          <th scope="col" style={{ whiteSpace: 'nowrap' }}>Firm Name</th>
          <th>Claim No.</th>
          <th>Repair No.</th>
          <th>Vehicle ID</th>
          <th>Vehicle</th>
          <th>Reason For Repair</th>
          <th>Department</th>
          {activeStage !== 'incident' && <th>Date of Accident</th>}
          {activeStage !== 'incident' && <th>Insurance Co.</th>}
          {activeStage === 'all' && <th>Current Stage</th>}
          {activeStage === 'process' && <th>Policy No.</th>}
          {activeStage !== 'incident' && <th>Est. Amount</th>}
          {activeStage === 'process' && <th>Surveyor Details</th>}
          {activeStage === 'process' && <th>Survey Status</th>}
          {activeStage === 'settlement' && (
            <>
              <th>Claim Intimated Date</th>
              <th>Claim Intimation No. / Ticket</th>
              <th>Surveyor Name</th>
              <th>Surveyor Mobile No.</th>
              <th>Survey Date</th>
              <th>Survey Status</th>
              <th>Claim Current Status</th>
              <th>Survey Assessment & Inspection Remarks</th>
              <th style={{ textAlign: 'center' }}>Survey Report / Documents</th>
            </>
          )}
          {activeStage === 'received' && (
            <>
              <th>Approved Amount</th>
              <th>Approved On</th>
              <th>Repair Bill</th>
            </>
          )}
          {activeStage !== 'incident' && <th>Claim Mode</th>}
          {activeStage !== 'incident' && activeStage !== 'received' && <th>Expected Settlement</th>}
          {activeStage === 'incident' && <th>Status</th>}
          <th style={{ textAlign: 'center' }}>Action</th>
        </tr>
      </thead>
      <tbody>
        {list.map(claim => {
          const matchedRepair = repairs.find(r => r.repairNo === claim.repairNo);
          const vehicleId = claim.vehicleId || matchedRepair?.vehicleId || '';
          const reasonForRepair = claim.reasonForRepair || claim.accidentReason || matchedRepair?.reasonForRepair || '—';
          const department = claim.department || matchedRepair?.department || '—';
          const safeMode = (claim.claimMode && (claim.claimMode.includes('Cashless') || claim.claimMode.includes('Reimbursement')))
            ? claim.claimMode
            : 'Cashless Claim (Network Garage)';
          const expDate = (claim.expectedSettlementDate && /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(claim.expectedSettlementDate))
            ? claim.expectedSettlementDate
            : calculateExpectedSettlementDate(claim.claimIntimatedDate || claim.dateOfAccident || claim.createdAt, safeMode);
          const isCashless = safeMode.includes('Cashless');
          const isReimb = safeMode.includes('Reimbursement');
          const estAmt = claim.estimatedClaimAmount || matchedRepair?.estimatedClaimAmount || '';
          const insCompany = claim.insuranceCompany || matchedRepair?.insuranceCompany || '';
          const currStage = getClaimCurrentStage(claim);

          return (
            <tr key={claim.claimNo}>
              <td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{getFirmName(claim)}</td>
              <td><span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#ea580c' }}>{claim.claimNo}</span></td>
              <td><span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#059669' }}>{claim.repairNo}</span></td>
              <td>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a', background: '#f1f5f9', padding: '3px 8px', borderRadius: 6, fontSize: 12 }}>
                  {vehicleId || '—'}
                </span>
              </td>
              <td><div style={{ fontWeight: 700, color: '#0f172a' }}>{claim.vehicleName}</div></td>
              <td style={{ maxWidth: 220, whiteSpace: 'normal', wordBreak: 'break-word', fontSize: 12.5, color: '#334155' }}>
                {reasonForRepair}
              </td>
              <td>
                <span style={{
                  background: '#f8fafc', border: '1px solid #e2e8f0', color: '#475569',
                  padding: '2px 8px', borderRadius: 6, fontSize: 11.5, fontWeight: 700
                }}>
                  {department}
                </span>
              </td>

              {activeStage !== 'incident' && <td>{formatDate(claim.dateOfAccident)}</td>}
              {activeStage !== 'incident' && <td>{insCompany || '—'}</td>}

              {activeStage === 'all' && (
                <td>
                  <span style={{
                    fontSize: 11.5, fontWeight: 800, padding: '3px 8px', borderRadius: 6,
                    background: currStage === 'incident' ? '#fff7ed' : currStage === 'process' ? '#f0f9ff' : '#ecfdf5',
                    color: currStage === 'incident' ? '#ea580c' : currStage === 'process' ? '#0284c7' : '#059669',
                    border: currStage === 'incident' ? '1px solid #fed7aa' : currStage === 'process' ? '1px solid #bae6fd' : '1px solid #a7f3d0'
                  }}>
                    {currStage === 'incident' ? '1. Incident' : currStage === 'process' ? '2. Process' : currStage === 'received' ? '4. Amount Received' : '3. Settlement'}
                  </span>
                </td>
              )}

              {activeStage === 'process' && (
                <td><span style={{ fontFamily: 'monospace', fontSize: 12 }}>{claim.policyNo || '—'}</span></td>
              )}

              {activeStage !== 'incident' && (
                <td>
                  {estAmt ? (
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>
                      ₹{Number(estAmt).toLocaleString('en-IN')}
                    </span>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>—</span>
                  )}
                </td>
              )}

              {activeStage === 'process' && (
                <td>
                  {claim.surveyorName ? (
                    <div>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 12 }}>{claim.surveyorName}</div>
                      {claim.surveyorMobileNo && <div style={{ fontSize: 11, color: '#64748b' }}>{claim.surveyorMobileNo}</div>}
                    </div>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: 12 }}>Awaiting Surveyor</span>
                  )}
                </td>
              )}

              {activeStage === 'process' && (
                <td>
                  <Badge label={claim.surveyStatus || 'Pending'} variant={claim.surveyStatus === 'Completed' ? 'success' : 'warning'} />
                </td>
              )}

              {activeStage === 'settlement' && (
                <>
                  <td><span style={{ fontSize: 12.5 }}>{formatDate(claim.claimIntimatedDate) || '—'}</span></td>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#334155', fontSize: 12 }}>
                      {claim.claimIntimationNo || '—'}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 12.5 }}>
                      {claim.surveyorName || '—'}
                    </div>
                  </td>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#475569' }}>
                      {claim.surveyorMobileNo || '—'}
                    </span>
                  </td>
                  <td><span style={{ fontSize: 12.5 }}>{formatDate(claim.surveyDate) || '—'}</span></td>
                  <td>
                    <Badge
                      label={claim.surveyStatus || 'Pending'}
                      variant={claim.surveyStatus === 'Completed' ? 'success' : claim.surveyStatus === 'Scheduled' ? 'info' : 'warning'}
                    />
                  </td>
                  <td>
                    <span style={{
                      fontSize: 11.5, fontWeight: 700, padding: '3px 8px', borderRadius: 6,
                      background: '#f0f9ff', color: '#0284c7', border: '1px solid #bae6fd'
                    }}>
                      {claim.claimStatus || 'Claim Under Process'}
                    </span>
                  </td>
                  <td style={{ maxWidth: 220, whiteSpace: 'normal', wordBreak: 'break-word', fontSize: 12, color: '#334155' }}>
                    {claim.remarks || '—'}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {(() => {
                      const doc = claim.otherDocuments;
                      const url = typeof doc === 'object' ? doc?.url : doc;
                      return url ? (
                        <button
                          type="button"
                          className="btn btn-xs btn-outline"
                          onClick={(e) => { e.stopPropagation(); openDocument(url); }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 11.5, fontWeight: 600 }}
                        >
                          <FileText size={12} /> View Doc
                        </button>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
                      );
                    })()}
                  </td>
                </>
              )}

              {activeStage === 'received' && (() => {
                const del = deliveries.find(d => d.repairNo && d.repairNo === claim.repairNo);
                const bill = del?.billAmount || matchedRepair?.billAmount;
                return (
                  <>
                    <td style={{ fontWeight: 800, color: '#059669' }}>{claim.claimApprovedAmount ? `₹${Number(claim.claimApprovedAmount).toLocaleString('en-IN')}` : '—'}</td>
                    <td style={{ fontSize: 12.5 }}>{formatDate(claim.claimSettlementDate) || '—'}</td>
                    <td style={{ fontWeight: 700 }}>{bill ? `₹${Number(bill).toLocaleString('en-IN')}` : '—'}</td>
                  </>
                );
              })()}

              {activeStage !== 'incident' && (
                <td>
                  {isCashless ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 11.5 }}>
                      ⚡ Cashless (Network)
                    </span>
                  ) : isReimb ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#ede9fe', color: '#6d28d9', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 11.5 }}>
                      💰 Reimbursement
                    </span>
                  ) : (
                    <span style={{ color: '#64748b', fontSize: 12 }}>—</span>
                  )}
                </td>
              )}

              {activeStage !== 'incident' && activeStage !== 'received' && (
                <td>
                  <div>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatDate(expDate)}</div>
                    {isCashless && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#0284c7' }}>Within 24–48h</span>}
                    {isReimb && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#7c3aed' }}>Within 7–15 Days</span>}
                  </div>
                </td>
              )}

              {activeStage === 'incident' && (
                <td>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa',
                    padding: '3px 9px', borderRadius: 6, fontSize: 12, fontWeight: 700
                  }}>
                    <Clock size={12} /> Pending Submission
                  </span>
                </td>
              )}

              <td style={{ textAlign: 'center' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
                  {canEdit ? (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => openStageActionModal(claim)}
                      style={{
                        fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px',
                        background: (activeStage === 'process' || (activeStage === 'all' && currStage === 'process'))
                          ? '#0284c7'
                          : (activeStage === 'settlement' || (activeStage === 'all' && currStage === 'settlement'))
                          ? '#059669'
                          : (activeStage === 'received' || (activeStage === 'all' && currStage === 'received'))
                          ? '#7c3aed'
                          : '#ea580c',
                        borderColor: 'transparent'
                      }}
                    >
                      <FileCheck size={14} />
                      {activeStage === 'incident'
                        ? 'Submit Claim'
                        : activeStage === 'process'
                        ? 'Update Process'
                        : activeStage === 'settlement'
                        ? 'Settle Claim'
                        : activeStage === 'received'
                        ? 'Record Amount Received'
                        : currStage === 'incident'
                        ? '1. Submit Claim'
                        : currStage === 'process'
                        ? '2. Update Process'
                        : currStage === 'received'
                        ? '4. Record Amount Received'
                        : '3. Settle Claim'}
                    </button>
                  ) : (
                    <button
                      className="btn btn-sm btn-outline"
                      onClick={() => { setSelected(claim); setModal('view'); }}
                      style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 12px' }}
                    >
                      <Eye size={13} /> View
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      title="Edit Claim Details"
                      onClick={() => { setSelected(claim); setModal('edit'); }}
                      style={{ color: '#0284c7', background: '#f0f9ff', padding: '6px 8px', borderRadius: 6 }}
                    >
                      <Edit2 size={14} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  /* ─────────────────────────────────────────────────────────────
     RENDER: COMPLETED CLAIMS TABLE
     Columns tailored for active stage
     ───────────────────────────────────────────────────────────── */
  const renderCompletedTable = (list) => (
    <table className="data-table">
      <thead>
        <tr>
          <th scope="col" style={{ whiteSpace: 'nowrap' }}>Firm Name</th>
          <th>Claim No.</th>
          <th>Repair No.</th>
          <th>Vehicle ID</th>
          <th>Vehicle</th>
          <th>Reason For Repair</th>
          <th>Department</th>
          <th>Date of Accident</th>
          <th>Insurance Co.</th>
          {activeStage === 'process' && <th>Policy No.</th>}
          <th>Est. Amount</th>
          {activeStage === 'process' && <th>Surveyor</th>}
          {activeStage === 'process' && <th>Survey Status</th>}
          {(activeStage === 'settlement' || activeStage === 'all' || activeStage === 'received') && <th>Approved Amount</th>}
          {(activeStage === 'settlement' || activeStage === 'all' || activeStage === 'received') && <th>{activeStage === 'received' ? 'Approved On' : 'Settlement Date'}</th>}
          {activeStage === 'received' && (
            <>
              <th>Amount Received On</th>
              <th>Amount Received</th>
              <th>Deduction</th>
              <th>Paid To (Garage)</th>
              <th>Company Share</th>
            </>
          )}
          <th>Claim Mode</th>
          {activeStage !== 'received' && <th>Expected Settlement</th>}
          <th>Stage Status</th>
          <th style={{ textAlign: 'center' }}>Actions</th>
        </tr>
      </thead>
      <tbody>
        {list.map(claim => {
          const matchedRepair = repairs.find(r => r.repairNo === claim.repairNo);
          const vehicleId = claim.vehicleId || matchedRepair?.vehicleId || '';
          const reasonForRepair = claim.reasonForRepair || claim.accidentReason || matchedRepair?.reasonForRepair || '—';
          const department = claim.department || matchedRepair?.department || '—';
          const docList = [
            { label: 'Photos', url: claim.accidentPhotos },
            { label: 'Report', url: claim.policeReport },
            { label: 'FIR', url: claim.firCopy },
            { label: 'Other', url: claim.otherDocuments },
            { label: 'Payment', url: claim.paymentReceipt },
          ].filter(d => !!d.url);
          const safeMode = (claim.claimMode && (claim.claimMode.includes('Cashless') || claim.claimMode.includes('Reimbursement')))
            ? claim.claimMode
            : 'Cashless Claim (Network Garage)';
          const isCashless = safeMode.includes('Cashless');
          const isReimb = safeMode.includes('Reimbursement');
          const estAmt = claim.estimatedClaimAmount || matchedRepair?.estimatedClaimAmount || '';
          const insCompany = claim.insuranceCompany || matchedRepair?.insuranceCompany || '';
          const expDate = (claim.expectedSettlementDate && /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(claim.expectedSettlementDate))
            ? claim.expectedSettlementDate
            : calculateExpectedSettlementDate(claim.dateOfAccident || claim.createdAt, safeMode);

          return (
            <tr key={claim.claimNo}>
              <td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{getFirmName(claim)}</td>
              <td><span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#ea580c' }}>{claim.claimNo}</span></td>
              <td><span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#059669' }}>{claim.repairNo}</span></td>
              <td>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a', background: '#f1f5f9', padding: '3px 8px', borderRadius: 6, fontSize: 12 }}>
                  {vehicleId || '—'}
                </span>
              </td>
              <td><div style={{ fontWeight: 700, color: '#0f172a' }}>{claim.vehicleName}</div></td>
              <td style={{ maxWidth: 200, whiteSpace: 'normal', wordBreak: 'break-word', fontSize: 12.5, color: '#334155' }}>
                {reasonForRepair}
              </td>
              <td>
                <span style={{
                  background: '#f8fafc', border: '1px solid #e2e8f0', color: '#475569',
                  padding: '2px 8px', borderRadius: 6, fontSize: 11.5, fontWeight: 700
                }}>
                  {department}
                </span>
              </td>
              <td>{formatDate(claim.dateOfAccident)}</td>
              <td>{insCompany || '—'}</td>

              {activeStage === 'process' && (
                <td><span style={{ fontFamily: 'monospace', fontSize: 12 }}>{claim.policyNo || '—'}</span></td>
              )}

              <td>{estAmt ? `₹${Number(estAmt).toLocaleString('en-IN')}` : '—'}</td>

              {activeStage === 'process' && (
                <td><span style={{ fontWeight: 700, fontSize: 12 }}>{claim.surveyorName || 'Assigned'}</span></td>
              )}

              {activeStage === 'process' && (
                <td><Badge label={claim.surveyStatus || 'Completed'} variant="success" /></td>
              )}

              {(activeStage === 'settlement' || activeStage === 'all' || activeStage === 'received') && (
                <td>
                  {claim.claimApprovedAmount ? (
                    <span style={{ fontWeight: 800, color: '#059669', fontSize: 13 }}>
                      ₹{Number(claim.claimApprovedAmount).toLocaleString('en-IN')}
                    </span>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>—</span>
                  )}
                </td>
              )}

              {(activeStage === 'settlement' || activeStage === 'all' || activeStage === 'received') && (
                <td>
                  {claim.claimSettlementDate ? (
                    <div style={{ fontWeight: 700, color: '#059669' }}>
                      {formatDate(claim.claimSettlementDate)}
                    </div>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>—</span>
                  )}
                </td>
              )}

              {activeStage === 'received' && (() => {
                const inr = (v) => (v !== undefined && v !== null && v !== '' ? `₹${Number(v).toLocaleString('en-IN')}` : '—');
                return (
                  <>
                    <td style={{ fontWeight: 700, color: '#6d28d9', whiteSpace: 'nowrap' }}>{formatDate(claim.claimReceivedDate) || '—'}</td>
                    <td style={{ fontWeight: 800, color: '#0f172a' }}>{inr(claim.claimReceivedAmount)}</td>
                    <td style={{ fontWeight: 700, color: Number(claim.claimDeductionAmount) > 0 ? '#dc2626' : '#475569' }}>
                      {inr(claim.claimDeductionAmount)}
                      {claim.deductionReason && <div style={{ fontSize: 11, color: '#64748b', fontWeight: 500 }}>{claim.deductionReason}</div>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{isCashless ? (claim.receivedAccount || '—') : '—'}</td>
                    <td style={{ fontWeight: 700 }}>{isCashless ? inr(claim.companyShareAmount) : '—'}</td>
                  </>
                );
              })()}

              <td>
                {isCashless ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 11.5 }}>
                    ⚡ Cashless
                  </span>
                ) : isReimb ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#ede9fe', color: '#6d28d9', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 11.5 }}>
                    💰 Reimbursement
                  </span>
                ) : (
                  <span style={{ color: '#64748b', fontSize: 12 }}>—</span>
                )}
              </td>

              {activeStage !== 'received' && (
                <td>
                  <div>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatDate(expDate)}</div>
                    {isCashless && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#0284c7' }}>Within 24–48h</span>}
                    {isReimb && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#7c3aed' }}>Within 7–15 Days</span>}
                  </div>
                </td>
              )}

              <td>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  background: '#ecfdf5', color: '#047857', padding: '3px 8px',
                  borderRadius: 6, fontSize: 11.5, fontWeight: 800
                }}>
                  {activeStage === 'incident'
                    ? '✓ Incident Submitted'
                    : activeStage === 'process'
                    ? '✓ Survey & Process Done'
                    : activeStage === 'settlement'
                    ? (claim.claimStatus === 'Rejected' ? '❌ Rejected' : '✓ Claim Settled')
                    : activeStage === 'received'
                    ? (isCashless ? '✓ Paid to Garage' : '✓ Amount Received')
                    : (claim.claimStatus === 'Rejected' ? '❌ Rejected' : '✓ Settled')}
                </span>
              </td>

              <td style={{ textAlign: 'center' }}>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                  <button className="btn btn-ghost btn-xs" title="View Details" onClick={() => { setSelected(claim); setModal('view'); }}><Eye size={15} /></button>
                  {isAdmin && (
                    <button className="btn btn-ghost btn-xs" title="Edit Claim" onClick={() => { setSelected(claim); setModal('edit'); }}><Edit2 size={15} /></button>
                  )}
                  {isAdmin && (activeStage === 'settlement' || activeStage === 'all' || activeStage === 'received') && (
                    <button className="btn btn-ghost btn-xs" title="Delete Claim" style={{ color: '#ef4444' }} onClick={() => setDeleteDialog(claim)}><Trash2 size={15} /></button>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div>
      {!canEdit && <ReadOnlyNotice moduleName="Accident & Insurance Claims" />}

      {/* Page Header */}
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#059669', background: '#ecfdf5', padding: '2px 8px', borderRadius: 6 }}>
              Accident & Insurance Claims
            </span>
          </div>
          <h1 className="page-title">
            {activeStage === 'incident' 
              ? 'Claim of Accident' 
              : activeStage === 'process' 
              ? 'Process of Claim' 
              : activeStage === 'received'
              ? 'Claim Amount Received'
              : 'Claim Settlement'}
          </h1>
        </div>
      </div>

      {/* 2 Main Status Tabs (Pending Claims & Completed Claims) */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => { setStatusTab('pending'); setPage(1); }}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '9px 20px', borderRadius: 10, fontWeight: 700, fontSize: 13.5,
            cursor: 'pointer', transition: 'all 0.15s',
            background: statusTab === 'pending' ? '#059669' : '#ffffff',
            color: statusTab === 'pending' ? '#ffffff' : '#475569',
            border: statusTab === 'pending' ? '1.5px solid #059669' : '1.5px solid #e2e8f0',
            boxShadow: statusTab === 'pending' ? '0 4px 12px rgba(5, 150, 105, 0.25)' : 'none',
          }}
        >
          <Clock size={16} />
          Pending Claims
          <span style={{
            background: statusTab === 'pending' ? 'rgba(255,255,255,0.25)' : '#ecfdf5',
            color: statusTab === 'pending' ? '#ffffff' : '#059669',
            padding: '2px 8px', borderRadius: 20, fontSize: 11.5, fontWeight: 800
          }}>
            {stagePendingClaims.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => { setStatusTab('completed'); setPage(1); }}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '9px 20px', borderRadius: 10, fontWeight: 700, fontSize: 13.5,
            cursor: 'pointer', transition: 'all 0.15s',
            background: statusTab === 'completed' ? '#059669' : '#ffffff',
            color: statusTab === 'completed' ? '#ffffff' : '#475569',
            border: statusTab === 'completed' ? '1.5px solid #059669' : '1.5px solid #e2e8f0',
            boxShadow: statusTab === 'completed' ? '0 4px 12px rgba(5, 150, 105, 0.25)' : 'none',
          }}
        >
          <CheckCircle2 size={16} />
          Completed Claims
          <span style={{
            background: statusTab === 'completed' ? 'rgba(255,255,255,0.25)' : '#f1f5f9',
            color: statusTab === 'completed' ? '#ffffff' : '#64748b',
            padding: '2px 8px', borderRadius: 20, fontSize: 11.5, fontWeight: 800
          }}>
            {stageCompletedClaims.length}
          </span>
        </button>
      </div>

      <div className="data-table-container">
        <div className="filter-bar">
          <div className="search-wrapper">
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              placeholder={
                statusTab === 'pending' 
                  ? 'Search pending claims...' 
                  : statusTab === 'completed'
                  ? 'Search completed claims...'
                  : 'Search all claims...'
              }
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
            />
          </div>

          {statusTab === 'completed' ? (
            <Select className="form-select" style={{ width: 180 }} value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">All Statuses</option>
              {settlementStatuses.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          ) : (
            <Select className="form-select" style={{ width: 210 }} value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">All Process Statuses</option>
              {processStatuses.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          )}

          {(search || statusFilter) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setStatusFilter(''); }}>
              <X size={14} /> Clear
            </button>
          )}
        </div>

        <div style={{ overflowX: 'auto', padding: statusTab === 'both' ? '16px' : '0' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 0' }}>
              <SpeedingCarLoader size="medium" />
            </div>
          ) : statusTab === 'pending' ? (
            /* ─────────────────────────────────────────────────────────────
               TAB 1: PENDING TABLE
               ───────────────────────────────────────────────────────────── */
            filteredPending.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="No pending accident claims"
                message="All claims for this stage have been completed or moved to the next step. New claims will appear automatically when marked with 'Insurance Claimed: Yes' in Car Repair."
              />
            ) : (
              renderPendingTable(pagedList)
            )
          ) : (
            /* ─────────────────────────────────────────────────────────────
               TAB 2: COMPLETED TABLE
               ───────────────────────────────────────────────────────────── */
            filteredCompleted.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No completed claims"
                message="Claims that complete this stage will appear here."
              />
            ) : (
              renderCompletedTable(pagedList)
            )
          )}
        </div>

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={currentList.length}
          itemsPerPage={ITEMS_PER_PAGE}
        />
      </div>

      {/* Edit Claim Modal (Full Form) */}
      <Modal isOpen={modal === 'edit'} onClose={() => { setModal(null); setPreselectedRepairNo(null); }}
        title={`Edit Claim — ${selected?.claimNo}`} icon={AlertTriangle} size="xl">
        <ClaimForm claim={selected} claims={claims} repairs={repairs} preselectedRepairNo={preselectedRepairNo}
          onClose={() => { setModal(null); setPreselectedRepairNo(null); }} onSaved={() => { setModal(null); setPreselectedRepairNo(null); handleStageChange('incident'); load(); }} />
      </Modal>

      {/* Stage Action Form Modal (Opens when user clicks Action button in Pending table) */}
      <Modal isOpen={modal === 'process'} onClose={() => { setModal(null); setSelected(null); }}
        title={
          modalStage === 'incident' 
            ? `Stage 1: Claim of Accident — ${selected?.claimNo}`
            : modalStage === 'process'
            ? `Stage 2: Process of Claim — ${selected?.claimNo}`
            : modalStage === 'received'
            ? `Stage 4: Claim Amount Received — ${selected?.claimNo}`
            : `Stage 3: Claim Settlement — ${selected?.claimNo}`
        }
        icon={modalStage === 'received' ? BanknoteArrowDown : modalStage === 'settlement' ? CheckCircle2 : modalStage === 'process' ? Clock : Shield}
        size="lg"
      >
        {selected && (
          <ClaimProcessForm
            claim={selected}
            targetStage={modalStage}
            repairs={repairs}
            cars={cars}
            deliveries={deliveries}
            onClose={() => { setModal(null); setSelected(null); }}
            onSaved={(stg, finalStatus) => {
              setModal(null);
              setSelected(null);
              load();
              if (stg === 'incident') {
                handleStageChange('process');
              } else if (stg === 'process') {
                handleStageChange('settlement');
              } else if (stg === 'settlement' && finalStatus !== 'Rejected') {
                handleStageChange('received');
              } else {
                setStatusTab('completed');
              }
            }}
          />
        )}
      </Modal>

      {/* View Modal */}
      <Modal isOpen={modal === 'view'} onClose={() => setModal(null)}
        title={`Claim Details — ${selected?.claimNo}`} icon={AlertTriangle} size="lg">
        {selected && (() => {
          const matchedRepair = repairs.find(r => r.repairNo === selected.repairNo);
          const matchedCar = cars.find(c => 
            (selected.vehicleId && c.vehicleId === selected.vehicleId) || 
            (matchedRepair?.vehicleId && c.vehicleId === matchedRepair.vehicleId) || 
            (selected.vehicleName && c.carName && c.carName.toLowerCase() === selected.vehicleName.toLowerCase())
          );
          const regNo = selected.registrationNo || matchedRepair?.registrationNo || matchedCar?.registrationNo || '—';
          const driver = selected.driverName || matchedRepair?.whoTakingCar || matchedRepair?.driverName || '—';
          const mobile = selected.driverMobileNo || matchedRepair?.driverMobileNo || '—';
          const time = selected.timeOfAccident || matchedRepair?.timeOfAccident || '—';
          const loc = selected.accidentLocation || '—';

          return (
            <div>
              <ClaimStatusStepper status={selected.claimStatus} />
              <div style={{ marginTop: 20 }}>
                {/* 1. Incident & Vehicle Information */}
                <div className="form-section-header" style={{ marginBottom: 12 }}>
                  <div className="form-section-icon"><AlertTriangle size={17} strokeWidth={2.2} /></div>
                  <div className="form-section-title">Incident & Vehicle Details</div>
                </div>
                <div className="detail-grid" style={{ marginBottom: 18 }}>
                  {[
                    ['Claim No.', selected.claimNo],
                    ['Repair No.', selected.repairNo],
                    ['Vehicle ID', selected.vehicleId || matchedRepair?.vehicleId || matchedCar?.vehicleId || '—'],
                    ['Vehicle', selected.vehicleName || matchedCar?.carName || '—'],
                    ['Department', selected.department || matchedRepair?.department || '—'],
                    ['Reason For Repair', selected.reasonForRepair || selected.accidentReason || matchedRepair?.reasonForRepair || '—'],
                    ['Registration No.', regNo],
                    ['Date of Accident', formatDate(selected.dateOfAccident)],
                    ['Time of Accident', time],
                    ['Accident Location', loc],
                    ['Driver Name', driver],
                    ['Driver Mobile', mobile],
                  ].map(([l, v]) => (
                    <div key={l} className="detail-item"><label>{l}</label><div className="value">{v || '—'}</div></div>
                  ))}
                </div>

              {/* 2. Insurance & Policy Coverage */}
              <div className="form-section-header" style={{ marginBottom: 12 }}>
                <div className="form-section-icon"><Shield size={17} strokeWidth={2.2} /></div>
                <div className="form-section-title">Insurance & Policy Coverage</div>
              </div>
              <div className="detail-grid" style={{ marginBottom: 18 }}>
                {(() => {
                  const validMode = (selected.claimMode && (selected.claimMode.includes('Cashless') || selected.claimMode.includes('Reimbursement')))
                    ? selected.claimMode
                    : 'Cashless Claim (Network Garage)';
                  const validExpDate = (selected.expectedSettlementDate && /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(selected.expectedSettlementDate))
                    ? selected.expectedSettlementDate
                    : calculateExpectedSettlementDate(selected.claimIntimatedDate || selected.dateOfAccident || today(), validMode);

                  return [
                    ['Insurance Company', selected.insuranceCompany || repairs.find(r => r.repairNo === selected.repairNo)?.insuranceCompany],
                    ['Policy No.', selected.policyNo],
                    ['Policy Validity', formatDate(selected.policyValidity)],
                    ['Type Of Claim', selected.typeOfClaim || 'Own Damage'],
                    ['Claim Settlement Mode', validMode],
                    ['Estimated Claim Amount', selected.estimatedClaimAmount ? `₹${Number(selected.estimatedClaimAmount).toLocaleString('en-IN')}` : '—'],
                    ['Expected Settlement Date', formatDate(validExpDate)],
                    ['FIR Required', selected.firRequired],
                  ].map(([l, v]) => (
                    <div key={l} className="detail-item"><label>{l}</label><div className="value">{v || '—'}</div></div>
                  ));
                })()}
              </div>

              {/* Settlement & Claim Amount Received (Stage 3 + 4) */}
              {isStage3Completed(selected) && (
                <>
                  <div className="form-section-header" style={{ marginBottom: 12 }}>
                    <div className="form-section-icon"><BanknoteArrowDown size={17} strokeWidth={2.2} /></div>
                    <div className="form-section-title">Settlement & Claim Amount Received</div>
                  </div>
                  <div className="detail-grid" style={{ marginBottom: 18 }}>
                    {(() => {
                      const inr = v => (v !== undefined && v !== null && v !== '' ? `₹${Number(v).toLocaleString('en-IN')}` : '—');
                      const cashlessView = isCashlessClaim(selected);
                      const rows = [
                        ['Approved Amount', inr(selected.claimApprovedAmount)],
                        ['Approved On', formatDate(selected.claimSettlementDate)],
                      ];
                      if (isClaimRejected(selected)) return rows.concat([['Status', 'Rejected']]).map(([l, v]) => (
                        <div key={l} className="detail-item"><label>{l}</label><div className="value">{v || '—'}</div></div>
                      ));
                      rows.push(
                        ['Amount Status', isStage4Completed(selected) ? (cashlessView ? 'Paid to Garage by Insurer' : 'Received in Company Account') : 'Pending'],
                        [cashlessView ? 'Insurer Paid Garage On' : 'Amount Received On', formatDate(selected.claimReceivedDate)],
                        [cashlessView ? 'Amount Paid to Garage' : 'Amount Received', inr(selected.claimReceivedAmount)],
                        ['Deduction', inr(selected.claimDeductionAmount)],
                        ['Deduction Reason', selected.deductionReason],
                        ['Payout Mode', selected.settlementPaymentMode],
                        ['UTR / Cheque No.', selected.settlementRefNo],
                      );
                      if (cashlessView) rows.push(['Paid To (Garage)', selected.receivedAccount], ['Company Share', inr(selected.companyShareAmount)]);
                      if (selected.claimReceiptRemarks) rows.push(['Remarks', selected.claimReceiptRemarks]);
                      return rows.map(([l, v]) => (
                        <div key={l} className="detail-item"><label>{l}</label><div className="value">{v || '—'}</div></div>
                      ));
                    })()}
                  </div>
                </>
              )}

              {/* 3. Process Claim: Documents & Evidence */}
              <div style={{ marginTop: 22, borderTop: '1px solid #e2e8f0', paddingTop: 18 }}>
                <div className="form-section-header" style={{ marginBottom: 14 }}>
                  <div className="form-section-icon"><FileText size={18} strokeWidth={2.2} /></div>
                  <div className="form-section-title">Claim Documents & Evidence</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                  {[
                    { label: 'Accident Photos', icon: '📷', key: 'accidentPhotos', url: selected.accidentPhotos },
                    { label: 'Police Report', icon: '📑', key: 'policeReport', url: selected.policeReport },
                    { label: 'Other Documents', icon: '📁', key: 'otherDocuments', url: selected.otherDocuments },
                    { label: 'FIR Copy', icon: '📋', key: 'firCopy', url: selected.firCopy, condition: selected.firRequired === 'Yes' || selected.firCopy },
                    { label: 'Payment Receipt / File', icon: '💳', key: 'paymentReceipt', url: selected.paymentReceipt, condition: !!selected.paymentReceipt },
                  ].filter(d => d.condition !== false).map(doc => {
                    const docUrl = typeof doc.url === 'object' ? doc.url?.url : doc.url;
                    const hasDoc = !!docUrl && String(docUrl).trim() !== '' && String(docUrl).trim() !== '—';
                    return (
                      <div key={doc.label} style={{
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: hasDoc ? '1.5px solid #a7f3d0' : '1px dashed #cbd5e1',
                        background: hasDoc ? '#ecfdf5' : '#f8fafc',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        minHeight: 90,
                        gap: 10
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: hasDoc ? '#065f46' : '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{doc.icon}</span> {doc.label}
                          </span>
                          <span style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 12,
                            background: hasDoc ? '#d1fae5' : '#f1f5f9',
                            color: hasDoc ? '#047857' : '#94a3b8'
                          }}>
                            {hasDoc ? 'Uploaded' : 'Not Uploaded'}
                          </span>
                        </div>
                        {hasDoc ? (
                          <button
                            type="button"
                            onClick={() => openDocument(docUrl, `${selected.claimNo}_${doc.key}`)}
                            className="btn btn-outline btn-sm"
                            style={{
                              width: '100%',
                              fontWeight: 700,
                              borderColor: '#34d399',
                              color: '#065f46',
                              background: '#ffffff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                            }}
                          >
                            <Eye size={14} /> View / Open {doc.label}
                          </button>
                        ) : (
                          <div style={{ fontSize: 11.5, color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', padding: '4px 0' }}>
                            — No file attached —
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {selected.claimStatus === 'Rejected' && selected.claimRejectedReason && (
                  <div className="detail-item" style={{ marginTop: 16 }}>
                    <label style={{ color: '#ef4444' }}>Rejection Reason</label>
                    <div className="value" style={{ color: '#ef4444' }}>{selected.claimRejectedReason}</div>
                  </div>
                )}
                {selected.remarks && (
                  <div className="detail-item" style={{ marginTop: 16 }}>
                    <label>Remarks</label>
                    <div className="value">{selected.remarks}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>

      <ConfirmDialog isOpen={!!deleteDialog} onClose={() => setDeleteDialog(null)} onConfirm={handleDelete}
        loading={deleting} title="Delete Claim"
        message={`Delete claim ${deleteDialog?.claimNo}? This cannot be undone.`}
        confirmLabel="Delete" confirmClass="btn btn-danger" />
    </div>
  );
};

export default AccidentClaims;
