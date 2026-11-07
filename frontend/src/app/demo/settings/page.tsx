'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sliders,
  Sparkles,
  Check,
  Plus,
  X,
  Tag,
  Building2,
  Camera,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';

export default function DemoSettingsPage() {
  const {
    extractionSettings,
    toggleExtractionField,
    categories,
    addCategory,
    removeCategory,
    departments,
    addDepartment,
    removeDepartment,
  } = useDemo();

  const [newCatInput, setNewCatInput] = useState<string>('');
  const [newDeptInput, setNewDeptInput] = useState<string>('');

  const handleAddCat = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatInput.trim()) {
      addCategory(newCatInput.trim());
      setNewCatInput('');
    }
  };

  const handleAddDept = (e: React.FormEvent) => {
    e.preventDefault();
    if (newDeptInput.trim()) {
      addDepartment(newDeptInput.trim());
      setNewDeptInput('');
    }
  };

  const fieldsConfig: Array<{
    key: keyof typeof extractionSettings;
    title: string;
    description: string;
    required?: boolean;
  }> = [
    {
      key: 'extractMerchant',
      title: 'Merchant & Vendor Name',
      description: 'Extracts official store name in Khmer and English',
      required: true,
    },
    {
      key: 'extractDate',
      title: 'Transaction Date',
      description: 'Parses receipt timestamp and standardizes to ISO-8601',
      required: true,
    },
    {
      key: 'extractTotal',
      title: 'Total Amount & Currency',
      description: 'Reads exact Riel (៛) or USD ($) paid',
      required: true,
    },
    {
      key: 'extractTin',
      title: 'Vendor TIN (Tax Identification Number)',
      description: 'Extracts 9-digit Cambodian GDT tax ID for VAT compliance',
    },
    {
      key: 'extractLineItems',
      title: 'Itemized Line Items & Quantities',
      description: 'Extracts table of items purchased (e.g. 2x Iced Latte, 1x Croissant)',
    },
    {
      key: 'extractVat',
      title: 'VAT (10%) Tax Extraction',
      description: 'Separates tax-exempt, taxable base, and input VAT amount',
    },
    {
      key: 'extractDepartment',
      title: 'Department & Project Allocation',
      description: 'Automatically tags expense to relevant cost center',
    },
  ];

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Title */}
      <div>
        <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
          AI Extraction & Schema Customization
        </h1>
        <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
          Customize what information Google Gemini AI extracts from receipts and configure your company expense categories.
        </p>
      </div>

      {/* 1. Extraction Fields Section */}
      <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #EFE8DE', padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
          <div style={{ background: '#7A222B', color: '#FFFFFF', padding: '6px', borderRadius: '8px', display: 'flex' }}>
            <Sparkles size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Receipt Extraction Fields
            </h2>
            <div style={{ fontSize: '12px', color: '#8C8075' }}>
              Toggle the fields you want the AI to capture when analyzing images
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
          {fieldsConfig.map((item) => {
            const isEnabled = extractionSettings[item.key];
            return (
              <div
                key={item.key}
                onClick={() => {
                  if (!item.required) {
                    toggleExtractionField(item.key);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 16px',
                  borderRadius: '10px',
                  border: isEnabled ? '1px solid #E2D9CD' : '1px solid #EFE8DE',
                  background: isEnabled ? '#FAF8F4' : '#FFFFFF',
                  cursor: item.required ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: isEnabled ? '#1F1916' : '#8C8075' }}>
                      {item.title}
                    </span>
                    {item.required && (
                      <span style={{ fontSize: '10px', background: '#F4EFE6', color: '#7A222B', fontWeight: 800, padding: '2px 6px', borderRadius: '4px' }}>
                        REQUIRED
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '2px' }}>
                    {item.description}
                  </div>
                </div>

                <div
                  style={{
                    width: '44px',
                    height: '24px',
                    borderRadius: '12px',
                    background: isEnabled ? '#7A222B' : '#E2D9CD',
                    position: 'relative',
                    transition: 'background 0.2s ease',
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#FFFFFF',
                      position: 'absolute',
                      top: '2px',
                      left: isEnabled ? '22px' : '2px',
                      transition: 'left 0.2s ease',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Custom Expense Categories */}
      <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #EFE8DE', padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
          <div style={{ background: '#E8BA5A', color: '#1F1916', padding: '6px', borderRadius: '8px', display: 'flex' }}>
            <Tag size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Company Expense Categories
            </h2>
            <div style={{ fontSize: '12px', color: '#8C8075' }}>
              Add or remove categories used for AI auto-tagging and financial reports
            </div>
          </div>
        </div>

        {/* Existing Category Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '16px', marginBottom: '16px' }}>
          {categories.map((cat) => (
            <div
              key={cat}
              style={{
                background: '#FAF7F2',
                border: '1px solid #E2D9CD',
                padding: '6px 12px',
                borderRadius: '20px',
                fontSize: '13px',
                fontWeight: 600,
                color: '#1F1916',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span>{cat}</span>
              {categories.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeCategory(cat)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#8C8075',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  title="Remove category"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add Category Form */}
        <form onSubmit={handleAddCat} style={{ display: 'flex', gap: '10px', maxWidth: '400px' }}>
          <input
            type="text"
            placeholder="New category (e.g. Travel, Software)"
            value={newCatInput}
            onChange={(e) => setNewCatInput(e.target.value)}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #E2D9CD',
              fontSize: '13px',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            style={{
              background: '#7A222B',
              color: '#FFFFFF',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Plus size={15} /> Add
          </button>
        </form>
      </div>

      {/* 3. Company Departments */}
      <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #EFE8DE', padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
          <div style={{ background: '#0D9488', color: '#FFFFFF', padding: '6px', borderRadius: '8px', display: 'flex' }}>
            <Building2 size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Departments & Cost Centers
            </h2>
            <div style={{ fontSize: '12px', color: '#8C8075' }}>
              Define the branches or departments for organizational bookkeeping
            </div>
          </div>
        </div>

        {/* Existing Department Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '16px', marginBottom: '16px' }}>
          {departments.map((dept) => (
            <div
              key={dept}
              style={{
                background: '#F0FDFA',
                border: '1px solid #99F6E4',
                padding: '6px 12px',
                borderRadius: '20px',
                fontSize: '13px',
                fontWeight: 600,
                color: '#0F766E',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span>{dept}</span>
              {departments.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeDepartment(dept)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#0D9488',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  title="Remove department"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add Department Form */}
        <form onSubmit={handleAddDept} style={{ display: 'flex', gap: '10px', maxWidth: '400px' }}>
          <input
            type="text"
            placeholder="New department (e.g. Marketing, HQ)"
            value={newDeptInput}
            onChange={(e) => setNewDeptInput(e.target.value)}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #E2D9CD',
              fontSize: '13px',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            style={{
              background: '#0D9488',
              color: '#FFFFFF',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Plus size={15} /> Add
          </button>
        </form>
      </div>

      {/* CTA to Test Live */}
      <div
        style={{
          background: '#F8F5EE',
          border: '1px solid #EFE8DE',
          borderRadius: '12px',
          padding: '18px 22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <div style={{ fontSize: '14px', fontWeight: 800, color: '#1F1916' }}>
            Ready to test your customized schema?
          </div>
          <div style={{ fontSize: '12px', color: '#8C8075' }}>
            Head over to the scanner and see your active categories and fields in action.
          </div>
        </div>
        <Link
          href="/demo/scan"
          style={{
            background: '#7A222B',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Camera size={15} /> Test Scanner Now →
        </Link>
      </div>
    </div>
  );
}

