'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  RefreshCw,
  FileText,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';
import { ReceiptData } from '@/types';
import styles from '../demo.module.css';

export default function DemoScanPage() {
  const router = useRouter();
  const { addReceipt, exchangeRate, categories, departments, extractionSettings } = useDemo();

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [transactionType, setTransactionType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');

  // Result state
  const [scannedResult, setScannedResult] = useState<{
    payee: string;
    receiptNo: string;
    date: string;
    total: number;
    currency: 'KHR' | 'USD';
    vat: number;
    vendorTin: string;
    category: string;
    department: string;
    items: Array<{ name: string; qty: number; price: number }>;
    confidence: number;
    imageUrl: string;
  } | null>(null);

  // Real Camera / File Upload Handler
  const processFile = async (file: File) => {
    setIsScanning(true);
    setErrorMessage('');
    setScanStepText('Uploading photo & stripping EXIF metadata...');

    try {
      const formData = new FormData();
      formData.append('file', file);

      setScanStepText('Analyzing with Google Gemini 3.5 Flash-Lite Vision AI...');

      const apiRes = await fetch('/api/scan', {
        method: 'POST',
        body: formData,
      });

      const data = await apiRes.json();

      if (!apiRes.ok || !data.success) {
        throw new Error(data.error || 'Failed to scan receipt image');
      }

      const ext = data.extracted || data.data || {};

      setScannedResult({
        payee: ext.vendor || ext.merchant_name || 'Scanned Merchant',
        receiptNo: ext.receiptNo || ext.invoice_number || `REC-${Math.floor(1000 + Math.random() * 9000)}`,
        date: ext.date || new Date().toISOString().split('T')[0],
        total: Number(ext.total || ext.total_amount || 0),
        currency: ext.currency === 'USD' ? 'USD' : 'KHR',
        vat: Number(ext.vat || ext.vat_amount || 0),
        vendorTin: (ext.vendorTin && ext.vendorTin !== '—') ? ext.vendorTin : (ext.tax_id || ''),
        category: ext.category || 'General',
        department: ext.department || 'Administration',
        items: ext.items || (ext.note ? [{ name: ext.note, qty: 1, price: Number(ext.total || ext.total_amount || 0) }] : []),
        confidence: ext.confidence ? (ext.confidence > 1 ? ext.confidence / 100 : ext.confidence) : 0.95,
        imageUrl: ext.imageUrl || data.imageUrl || URL.createObjectURL(file),
      });
    } catch (err: any) {
      console.error('File scan error:', err);
      setErrorMessage(err.message || 'Could not parse receipt. Please try another photo.');
    } finally {
      setIsScanning(false);
      setScanStepText('');
      if (uploadInputRef.current) {
        uploadInputRef.current.value = '';
      }
      if (cameraInputRef.current) {
        cameraInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  // Save to Demo LocalStorage and go to Home
  const handleSaveToLedger = () => {
    if (!scannedResult) return;

    const newReceipt: ReceiptData = {
      id: `demo-receipt-${Date.now()}`,
      date: scannedResult.date,
      receiptNo: scannedResult.receiptNo,
      payee: scannedResult.payee,
      vendorTin: scannedResult.vendorTin || null,
      description: scannedResult.items.length > 0
        ? scannedResult.items.map((i) => `${i.name} (x${i.qty || 1})`).join(', ')
        : 'Scanned receipt entry',
      department: scannedResult.department,
      project: 'Demo Operations',
      expenseCode: scannedResult.category,
      paymentMethod: scannedResult.currency === 'KHR' ? 'KHQR' : 'Card',
      currency: scannedResult.currency,
      rate: exchangeRate,
      amountExclVat: scannedResult.total - scannedResult.vat,
      vat: scannedResult.vat,
      total: scannedResult.total,
      totalBaseEquiv: scannedResult.currency === 'KHR' ? scannedResult.total : scannedResult.total * exchangeRate,
      status: 'APPROVED',
      claimant: { name: 'Demo Visitor', email: 'guest@komnottra.org' },
      approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
      imageUrl: scannedResult.imageUrl,
      type: transactionType,
    };

    addReceipt(newReceipt);
    router.push('/demo/home');
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div>
        <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
          {scannedResult ? 'Review Receipt Extraction' : 'Scan Receipt'}
        </h1>
        <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
          {scannedResult
            ? 'Verify the extracted details and save to your live demo ledger.'
            : 'Upload a receipt image or capture a photo with your camera.'}
        </p>
      </div>

      {errorMessage && (
        <div style={{ background: '#FCE8E6', border: '1px solid #F7A8A3', color: '#C5221F', padding: '12px 16px', borderRadius: '10px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={16} /> {errorMessage}
        </div>
      )}

      {/* Hidden File / Camera Inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Upload and Capture Actions */}
      {!scannedResult && !isScanning && (
        <div className={styles.scanActionsGrid}>
          {/* Upload */}
          <div
            onClick={() => uploadInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`${styles.scanOptionCard} ${styles.scanOptionCardUpload} ${isDragOver ? styles.scanOptionCardDragOver : ''}`}
          >
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconUpload}`}>
              <Upload size={26} />
            </div>
            <div>
              <h2 className={styles.scanOptionTitle}>Upload</h2>
              <p className={styles.scanOptionDesc}>Select photo or browse files</p>
            </div>
          </div>

          {/* Capture */}
          <div
            onClick={() => cameraInputRef.current?.click()}
            className={styles.scanOptionCard}
          >
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconCapture}`}>
              <Camera size={26} />
            </div>
            <div>
              <h2 className={styles.scanOptionTitle}>Capture</h2>
              <p className={styles.scanOptionDesc}>Take photo with camera</p>
            </div>
          </div>
        </div>
      )}

      {/* Loading Scanning State */}
      {isScanning && (
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '16px',
            border: '1px solid #EFE8DE',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(122, 34, 43, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#7A222B',
              animation: 'spin 1.5s linear infinite',
            }}
          >
            <RefreshCw size={28} />
          </div>
          <div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#1F1916' }}>
              Gemini Vision AI is Extracting Receipt Data
            </div>
            <div style={{ fontSize: '13px', color: '#7A222B', fontWeight: 600, marginTop: '4px' }}>
              {scanStepText}
            </div>
          </div>
        </div>
      )}

      {/* Results Verification Card */}
      {scannedResult && !isScanning && (
        <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #EFE8DE', overflow: 'hidden', boxShadow: '0 4px 16px rgba(0,0,0,0.06)' }}>
          <div style={{ background: '#7A222B', color: '#FFFFFF', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} color="#E8BA5A" />
              <span style={{ fontSize: '15px', fontWeight: 800 }}>Extraction Complete · Review & Save</span>
            </div>
            <span style={{ fontSize: '11px', background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: '10px', fontWeight: 700 }}>
              AI Confidence: {Math.round(scannedResult.confidence * 100)}%
            </span>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Transaction Type: Expense vs Income Toggle */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: '#FAF7F2',
                borderRadius: '12px',
                border: '1px solid #EFE8DE',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#1F1916' }}>
                  Transaction Type
                </div>
                <div style={{ fontSize: '11px', color: '#8C8075' }}>
                  Select whether this is an outgoing business expense or incoming revenue
                </div>
              </div>

              {/* Toggle Buttons */}
              <div
                style={{
                  display: 'inline-flex',
                  background: '#FFFFFF',
                  padding: '3px',
                  borderRadius: '10px',
                  border: '1px solid #E2D9CD',
                  gap: '3px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setTransactionType('EXPENSE')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: transactionType === 'EXPENSE' ? '#7A222B' : 'transparent',
                    color: transactionType === 'EXPENSE' ? '#FFFFFF' : '#6B5E55',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <ArrowUpRight size={15} /> Expense
                </button>
                <button
                  type="button"
                  onClick={() => setTransactionType('INCOME')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: transactionType === 'INCOME' ? '#0D9488' : 'transparent',
                    color: transactionType === 'INCOME' ? '#FFFFFF' : '#6B5E55',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <ArrowDownLeft size={15} /> Income
                </button>
              </div>
            </div>

            {/* Top Info Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>
                  {transactionType === 'INCOME' ? 'Payer / Source' : 'Vendor / Payee'}
                </label>
                <input
                  type="text"
                  value={scannedResult.payee}
                  onChange={(e) => setScannedResult({ ...scannedResult, payee: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
                />
              </div>

              {extractionSettings.extractTin && (
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Vendor TIN (Tax ID)</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={scannedResult.vendorTin}
                      onChange={(e) => setScannedResult({ ...scannedResult, vendorTin: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', fontSize: '14px', fontWeight: 700, marginTop: '4px', color: '#0D9488', outline: 'none' }}
                    />
                    {scannedResult.vendorTin && (
                      <span style={{ position: 'absolute', right: '10px', top: '13px', fontSize: '11px', color: '#0D9488', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <ShieldCheck size={13} /> GDT
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Total Amount</label>
                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                  <input
                    type="number"
                    step="0.01"
                    value={scannedResult.total}
                    onChange={(e) => setScannedResult({ ...scannedResult, total: Number(e.target.value) || 0 })}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid #D5C8B8',
                      background: '#FFFFFF',
                      fontSize: '14px',
                      fontWeight: 800,
                      color: transactionType === 'INCOME' ? '#0D9488' : '#7A222B',
                      outline: 'none',
                    }}
                  />
                  <select
                    value={scannedResult.currency}
                    onChange={(e) => setScannedResult({ ...scannedResult, currency: e.target.value as 'KHR' | 'USD' })}
                    style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontWeight: 700, outline: 'none' }}
                  >
                    <option value="KHR">KHR (៛)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>
                  {transactionType === 'INCOME' ? 'Income Category' : 'Expense Category'}
                </label>
                <select
                  value={scannedResult.category}
                  onChange={(e) => setScannedResult({ ...scannedResult, category: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {extractionSettings.extractDepartment && (
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', textTransform: 'uppercase' }}>Department</label>
                  <select
                    value={scannedResult.department}
                    onChange={(e) => setScannedResult({ ...scannedResult, department: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #D5C8B8', background: '#FFFFFF', color: '#1F1916', fontSize: '14px', fontWeight: 700, marginTop: '4px', outline: 'none' }}
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Line items if enabled and extracted */}
            {extractionSettings.extractLineItems && scannedResult.items && scannedResult.items.length > 0 && (
              <div style={{ background: '#FAF7F2', padding: '14px', borderRadius: '10px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#8C8075', marginBottom: '8px', textTransform: 'uppercase' }}>
                  AI-Extracted Line Items
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {scannedResult.items.map((item, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', borderBottom: '1px dashed #E2D9CD', paddingBottom: '4px' }}>
                      <span style={{ fontWeight: 600 }}>{item.qty || 1}x {item.name}</span>
                      <span style={{ fontWeight: 700, color: '#7A222B' }}>
                        {scannedResult.currency === 'USD' ? `$${(item.price || 0).toFixed(2)}` : `${(item.price || 0).toLocaleString()} ៛`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', borderTop: '1px solid #EFE8DE', paddingTop: '18px' }}>
              <button
                type="button"
                onClick={handleSaveToLedger}
                style={{
                  background: transactionType === 'INCOME' ? '#0D9488' : '#7A222B',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '12px 24px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  flex: 1,
                  justifyContent: 'center',
                  boxShadow: transactionType === 'INCOME'
                    ? '0 3px 10px rgba(13, 148, 136, 0.25)'
                    : '0 3px 10px rgba(122, 34, 43, 0.25)',
                  transition: 'all 0.15s ease',
                }}
              >
                <CheckCircle2 size={16} /> Save {transactionType === 'INCOME' ? 'Income' : 'Expense'} to Live Demo Ledger →
              </button>
              <button
                type="button"
                onClick={() => setScannedResult(null)}
                style={{
                  background: '#F4EFE6',
                  color: '#1F1916',
                  border: '1px solid #E2D9CD',
                  padding: '12px 18px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Scan Another
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

