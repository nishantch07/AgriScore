import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator, StyleSheet, Image } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLoanStore } from '../../store/useLoanStore';
import { apiService, KYCFlowData, CreditScoreBreakdown, BASE_HTTP_URL } from '../../services/api';
import { webSocketService } from '../../services/websocket';
import { colors } from '../../theme/colors';
import {
  Search, Eye, X, Check, FileCheck, ShieldAlert, Landmark, Phone, MapPin, Globe,
  Sprout, ShieldCheck, Zap, TrendingUp, Calculator, AlertTriangle, ChevronDown,
  Percent, Clock, Target, BarChart3, Brain, UserCheck, Banknote
} from 'lucide-react-native';

// ─── Helpers ────────────────────────────────────────────────────────────────
function SkeletonLoader() {
  return (
    <View style={{ marginVertical: 12, gap: 10 }}>
      <View style={{ backgroundColor: '#E5E7EB', borderRadius: 4, width: '80%', height: 18 }} />
      <View style={{ backgroundColor: '#E5E7EB', borderRadius: 4, width: '60%', height: 14 }} />
      <View style={{ backgroundColor: '#E5E7EB', borderRadius: 4, width: '90%', height: 14 }} />
      <View style={{ backgroundColor: '#E5E7EB', borderRadius: 4, width: '70%', height: 14 }} />
    </View>
  );
}

function calcEMI(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0 || annualRate <= 0) return 0;
  const r = (annualRate / 100) / 12;
  return Math.round((principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1));
}

function calcROI(principal: number, annualRate: number, months: number): number {
  const emi = calcEMI(principal, annualRate, months);
  const totalRepay = emi * months;
  const totalInterest = totalRepay - principal;
  return principal > 0 ? parseFloat(((totalInterest / principal) * 100).toFixed(1)) : 0;
}

const REJECTION_REASONS = [
  'High Debt-to-Income Ratio',
  'Insufficient Annual Income',
  'Poor Credit History',
  'Incomplete KYC Documentation',
  'High Climate Exposure Risk',
  'Crop Health Below Threshold',
  'Other / Manual Review',
];

const TENURE_OPTIONS = [6, 12, 18, 24, 36];

// ─── Component ──────────────────────────────────────────────────────────────
export default function VerificationPipelineScreen() {
  const { 
    allApplications, 
    lenderFarmersList, 
    fetchAllApplications, 
    fetchLenderFarmersList, 
    adminSubmitOffer, 
    isLoading, 
    isSaving 
  } = useLoanStore();
  
  const [selectedApp, setSelectedApp] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'applications' | 'farmers'>('applications');

  // Audited details state
  const [farmerKYC, setFarmerKYC] = useState<KYCFlowData | null>(null);
  const [farmerScore, setFarmerScore] = useState<CreditScoreBreakdown | null>(null);
  const [loadedFarmerId, setLoadedFarmerId] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);

  // Underwriting form state
  const [offeredRate, setOfferedRate] = useState('');
  const [offeredTenure, setOfferedTenure] = useState('');
  const [offeredAmount, setOfferedAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectReasons, setShowRejectReasons] = useState(false);

  // Live computed values
  const liveEMI = useMemo(() => {
    return calcEMI(
      parseFloat(offeredAmount) || 0,
      parseFloat(offeredRate) || 0,
      parseInt(offeredTenure) || 0
    );
  }, [offeredAmount, offeredRate, offeredTenure]);

  const liveROI = useMemo(() => {
    return calcROI(
      parseFloat(offeredAmount) || 0,
      parseFloat(offeredRate) || 0,
      parseInt(offeredTenure) || 0
    );
  }, [offeredAmount, offeredRate, offeredTenure]);

  const liveTotalRepayment = useMemo(() => {
    return liveEMI * (parseInt(offeredTenure) || 0);
  }, [liveEMI, offeredTenure]);

  const liveTotalInterest = useMemo(() => {
    return liveTotalRepayment - (parseFloat(offeredAmount) || 0);
  }, [liveTotalRepayment, offeredAmount]);

  // AI recommendation computed from score
  const aiRecommendation = useMemo(() => {
    if (!farmerScore || !selectedApp) return null;
    const score = farmerScore.overallScore;
    const isHighClass = score >= 85;
    const isMidClass = score >= 70;
    
    const maxAmount = isHighClass ? 800000 : isMidClass ? 500000 : 250000;
    const minRate = isHighClass ? 6.0 : isMidClass ? 7.5 : 9.0;
    const maxRate = isHighClass ? 7.5 : isMidClass ? 9.0 : 11.0;
    const recRate = parseFloat(((minRate + maxRate) / 2).toFixed(1));
    const recTenure = isHighClass ? 24 : isMidClass ? 18 : 12;
    const approvedAmount = Math.min(selectedApp.amount, maxAmount);
    const recEMI = calcEMI(approvedAmount, recRate, recTenure);
    const recROI = calcROI(approvedAmount, recRate, recTenure);

    // DTI calculation
    const income = farmerKYC?.annualIncome || 0;
    const debt = farmerKYC?.outstandingDebt || 0;
    const dti = income > 0 ? parseFloat(((debt / income) * 100).toFixed(1)) : 0;

    // Probability of default estimation
    let defaultProbability = 15; // base
    if (score >= 85) defaultProbability = 3;
    else if (score >= 75) defaultProbability = 8;
    else if (score >= 65) defaultProbability = 18;
    else defaultProbability = 30;
    if (dti > 50) defaultProbability += 10;

    const decision = defaultProbability <= 10 ? 'APPROVE' : defaultProbability <= 20 ? 'COUNTER-OFFER' : 'REJECT';

    return {
      maxAmount, minRate, maxRate, recRate, recTenure, approvedAmount,
      recEMI, recROI, dti, defaultProbability, decision
    };
  }, [farmerScore, selectedApp, farmerKYC]);

  useEffect(() => {
    fetchAllApplications();
    fetchLenderFarmersList();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      fetchAllApplications();
      fetchLenderFarmersList();
      if (isAuditing && selectedApp) {
        const cleanPull = async () => {
          try {
            const kyc = await apiService.getKYCDetails(selectedApp.farmerId);
            const score = await apiService.fetchCreditScore(selectedApp.farmerId);
            setFarmerKYC(kyc);
            setFarmerScore(score);
            setLoadedFarmerId(selectedApp.farmerId);
          } catch (err) {}
        };
        cleanPull();
      }
    }, [isAuditing, selectedApp])
  );

  useEffect(() => {
    if (!selectedApp) return;
    const handleUpdate = async (payload: any) => {
      if (selectedApp.farmerId === payload.farmerId) {
        try {
          const kyc = await apiService.getKYCDetails(payload.farmerId);
          const score = await apiService.fetchCreditScore(payload.farmerId);
          setFarmerKYC(kyc);
          setFarmerScore(score);
          setLoadedFarmerId(payload.farmerId);
        } catch (err) {}
      }
    };
    const unsub1 = webSocketService.addEventListener('KYC_SUBMITTED', handleUpdate);
    const unsub2 = webSocketService.addEventListener('FARMER_PROFILE_UPDATED', handleUpdate);
    return () => { unsub1(); unsub2(); };
  }, [selectedApp]);

  const handleInspect = async (app: any) => {
    setSelectedApp(app);
    setIsAuditing(true);
    setFarmerKYC(null);
    setFarmerScore(null);
    setLoadedFarmerId(null);
    setOfferedRate(String(app.interestRate));
    setOfferedTenure(String(app.tenureMonths));
    setOfferedAmount(String(app.amount));
    setRemarks('');
    setRejectionReason('');
    setShowRejectReasons(false);

    try {
      const kyc = await apiService.getKYCDetails(app.farmerId);
      const score = await apiService.fetchCreditScore(app.farmerId);
      setFarmerKYC(kyc);
      setFarmerScore(score);
      setLoadedFarmerId(app.farmerId);
    } catch (err: any) {
      Alert.alert('Load Error', 'Failed to retrieve farmer metrics.');
    }
  };

  const handleInspectFarmer = (farmer: KYCFlowData) => {
    const mockApp = {
      id: `mock-app-${farmer.farmerId || farmer.fullName}`,
      farmerId: farmer.farmerId || 'unknown',
      farmerName: farmer.fullName || 'Farmer',
      amount: 0,
      tenureMonths: 12,
      interestRate: 6.8,
      bankName: 'None',
      status: 'PENDING'
    };
    handleInspect(mockApp);
  };

  const handleActionApplication = async (status: 'OFFERED' | 'APPROVED' | 'REJECTED') => {
    if (!selectedApp) return;
    const rate = parseFloat(offeredRate);
    const tenure = parseInt(offeredTenure);

    if (isNaN(rate) || isNaN(tenure) || rate <= 0 || tenure <= 0) {
      Alert.alert('Invalid Terms', 'Please enter valid interest rate and tenure.');
      return;
    }

    if (status === 'REJECTED' && !rejectionReason) {
      Alert.alert('Reason Required', 'Please select a rejection reason before proceeding.');
      setShowRejectReasons(true);
      return;
    }

    const finalRemarks = status === 'REJECTED'
      ? `[REJECTED: ${rejectionReason}] ${remarks}`.trim()
      : remarks;

    try {
      await adminSubmitOffer(selectedApp.id, rate, tenure, status, finalRemarks);
      const statusLabel = status === 'OFFERED' ? 'Counter-Offer Sent' : status === 'APPROVED' ? 'Loan Approved' : 'Application Rejected';
      Alert.alert(statusLabel, `Loan status updated to ${status}.`, [
        { text: 'OK', onPress: () => { setIsAuditing(false); setSelectedApp(null); } }
      ]);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to update application.');
    }
  };

  const applyAITerms = () => {
    if (!aiRecommendation) return;
    setOfferedRate(String(aiRecommendation.recRate));
    setOfferedTenure(String(aiRecommendation.recTenure));
    setOfferedAmount(String(aiRecommendation.approvedAmount));
    setRemarks(`AI-recommended terms for AgriScore Grade ${farmerScore?.grade} (${farmerScore?.riskRating} RISK). Est. default probability: ${aiRecommendation.defaultProbability}%.`);
    Alert.alert('AI Terms Applied', 'Underwriting fields have been populated with AI recommendations. Review and adjust as needed.');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING': return colors.warning;
      case 'OFFERED': return '#3B82F6';
      case 'APPROVED': return colors.success;
      case 'REJECTED': return colors.error;
      default: return colors.muted;
    }
  };

  const getSeverityColor = (sev: string) => {
    switch (sev) {
      case 'LOW': return colors.success;
      case 'MEDIUM': return colors.warning;
      case 'HIGH': return colors.error;
      default: return colors.muted;
    }
  };

  const dataLoaded = farmerKYC && farmerScore && loadedFarmerId === selectedApp?.farmerId;

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <View style={styles.container}>
      {/* ─── LIST VIEW ──────────────────────────────────────────────────── */}
      {!isAuditing && (
        <View style={styles.pipelineHeader}>
          <Text style={styles.pipelineTitle}>Lender Underwriting Dashboard</Text>
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'applications' && styles.activeTabButton]}
              onPress={() => setActiveTab('applications')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'applications' && styles.activeTabButtonText]}>
                Applications ({allApplications.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'farmers' && styles.activeTabButton]}
              onPress={() => setActiveTab('farmers')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'farmers' && styles.activeTabButtonText]}>
                Farmers ({lenderFarmersList.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {!isAuditing ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {isLoading ? (
            <ActivityIndicator color={colors.primary} style={styles.loader} />
          ) : activeTab === 'applications' ? (
            allApplications.length === 0 ? (
              <Text style={styles.emptyText}>No active loan applications in the pipeline.</Text>
            ) : (
              allApplications.map((app) => (
                <View key={app.id} style={styles.appCard}>
                  <View style={styles.appHeader}>
                    <Text style={styles.farmerName}>{app.farmerName}</Text>
                    <View style={[styles.statusBadge, { backgroundColor: getStatusColor(app.status) + '15' }]}>
                      <Text style={[styles.statusText, { color: getStatusColor(app.status) }]}>{app.status}</Text>
                    </View>
                  </View>
                  <View style={styles.appRow}>
                    <View style={styles.appCol}>
                      <Text style={styles.appLabel}>Loan Amount</Text>
                      <Text style={styles.appValue}>₹{app.amount.toLocaleString()}</Text>
                    </View>
                    <View style={styles.appCol}>
                      <Text style={styles.appLabel}>Requested Terms</Text>
                      <Text style={styles.appValue}>{app.tenureMonths} Mo @ {app.interestRate}%</Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => handleInspect(app)} style={styles.inspectBtn}>
                    <Eye size={16} color={colors.white} />
                    <Text style={styles.inspectBtnText}>Audit & Underwrite</Text>
                  </TouchableOpacity>
                </View>
              ))
            )
          ) : (
            lenderFarmersList.length === 0 ? (
              <Text style={styles.emptyText}>No registered farmers onboarded yet.</Text>
            ) : (
              lenderFarmersList.map((farmer) => {
                const fid = farmer.farmerId || farmer.farmer_id || 'unknown';
                return (
                  <View key={fid} style={styles.appCard}>
                    <View style={styles.appHeader}>
                      <Text style={styles.farmerName}>{farmer.fullName}</Text>
                      <View style={[styles.statusBadge, { backgroundColor: colors.success + '15' }]}>
                        <Text style={[styles.statusText, { color: colors.success }]}>Registered</Text>
                      </View>
                    </View>
                    <View style={styles.appRow}>
                      <View style={styles.appCol}>
                        <Text style={styles.appLabel}>Mobile Number</Text>
                        <Text style={styles.appValue}>{farmer.mobile || 'N/A'}</Text>
                      </View>
                      <View style={styles.appCol}>
                        <Text style={styles.appLabel}>Location</Text>
                        <Text style={styles.appValue}>{farmer.district ? `${farmer.district}, ${farmer.state}` : 'N/A'}</Text>
                      </View>
                    </View>
                    <TouchableOpacity onPress={() => handleInspectFarmer(farmer)} style={styles.inspectBtn}>
                      <Eye size={16} color={colors.white} />
                      <Text style={styles.inspectBtnText}>Audit Profile</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )
          )}
        </ScrollView>
      ) : (

        /* ─── AUDIT VIEW (4-stage pipeline) ─────────────────────────────── */
        <ScrollView contentContainerStyle={styles.auditContent}>
          <View style={styles.auditHeaderRow}>
            <Text style={styles.auditTitle}>Underwriting Pipeline</Text>
            <TouchableOpacity onPress={() => setIsAuditing(false)} style={styles.closeBtn}>
              <X size={20} color={colors.charcoal} />
            </TouchableOpacity>
          </View>

          {/* ═══ STAGE 1: KYC Document Verification ═══════════════════════ */}
          <View style={styles.stageTag}>
            <View style={[styles.stageNum, { backgroundColor: '#EFF6FF' }]}>
              <Text style={[styles.stageNumText, { color: '#2563EB' }]}>1</Text>
            </View>
            <Text style={styles.stageLabel}>KYC & Document Verification</Text>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.auditFarmerName}>{selectedApp.farmerName}</Text>
            
            {!dataLoaded ? (
              <SkeletonLoader />
            ) : (
              <View style={styles.kycDetailsGrid}>
                {/* Verification checkmarks */}
                <View style={styles.verifyGrid}>
                  {[
                    { label: `${farmerKYC!.kycIdType} Verified`, ok: !!farmerKYC!.kycIdNumber },
                    { label: 'Bank Account Verified', ok: !!farmerKYC!.bankAccountNumber },
                    { label: 'GPS Location Match', ok: farmerKYC!.gpsLat > 0 },
                    { label: 'Farm Ownership Proof', ok: farmerKYC!.ownershipType === 'OWNED' },
                  ].map((v, i) => (
                    <View key={i} style={styles.verifyRow}>
                      {v.ok ? <Check size={14} color={colors.success} /> : <X size={14} color={colors.error} />}
                      <Text style={[styles.verifyText, { color: v.ok ? colors.success : colors.error }]}>{v.label}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.kycDetailsDivider} />

                <View style={styles.kycRow}>
                  <Phone size={14} color={colors.muted} />
                  <Text style={styles.kycText}>Mobile: {farmerKYC!.mobile}</Text>
                </View>
                <View style={styles.kycRow}>
                  <MapPin size={14} color={colors.muted} />
                  <Text style={styles.kycText}>Location: {farmerKYC!.village}, {farmerKYC!.district}, {farmerKYC!.state}</Text>
                </View>
                <View style={styles.kycRow}>
                  <Landmark size={14} color={colors.muted} />
                  <Text style={styles.kycText}>Bank: {farmerKYC!.bankName} (Acct: ...{farmerKYC!.bankAccountNumber ? String(farmerKYC!.bankAccountNumber).slice(-4) : 'N/A'})</Text>
                </View>

                <View style={styles.kycDetailsDivider} />
                
                <Text style={styles.subLabel}>Farm & Agronomics:</Text>
                <Text style={styles.metaRow}>• Land Area: {farmerKYC!.sizeAcres} Acres ({farmerKYC!.ownershipType})</Text>
                <Text style={styles.metaRow}>• Crop: {farmerKYC!.cropType} (Soil: {farmerKYC!.soilType})</Text>
                <Text style={styles.metaRow}>• Irrigation: {farmerKYC!.irrigationType}</Text>

                {farmerKYC!.cropFieldImage && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={[styles.subLabel, { marginBottom: 6 }]}>Verified Crop Field Photo:</Text>
                    <Image 
                      source={{ uri: String(farmerKYC!.cropFieldImage).startsWith('http') ? String(farmerKYC!.cropFieldImage) : `${BASE_HTTP_URL}${farmerKYC!.cropFieldImage}` }} 
                      style={{ width: '100%', height: 140, borderRadius: 8, resizeMode: 'cover' }} 
                    />
                  </View>
                )}

                <View style={styles.kycDetailsDivider} />
                <Text style={styles.subLabel}>Income & Debts:</Text>
                <Text style={styles.metaRow}>• Annual Income: ₹{farmerKYC!.annualIncome?.toLocaleString() || '0'}</Text>
                <Text style={styles.metaRow}>• Outstanding Debt: ₹{farmerKYC!.outstandingDebt?.toLocaleString() || '0'}</Text>
                
                {/* DTI Indicator */}
                {(() => {
                  const dti = farmerKYC!.annualIncome > 0
                    ? parseFloat(((farmerKYC!.outstandingDebt / farmerKYC!.annualIncome) * 100).toFixed(1))
                    : 0;
                  const dtiColor = dti <= 30 ? colors.success : dti <= 50 ? colors.warning : colors.error;
                  return (
                    <View style={[styles.dtiRow, { borderLeftColor: dtiColor }]}>
                      <Text style={styles.dtiLabel}>Debt-to-Income (DTI) Ratio:</Text>
                      <Text style={[styles.dtiValue, { color: dtiColor }]}>{dti}%</Text>
                    </View>
                  );
                })()}
              </View>
            )}
          </View>

          {/* ═══ AI Risk Rating (kept from original) ═════════════════════ */}
          <View style={styles.sectionCard}>
            <View style={styles.cardHeaderRow}>
              <ShieldCheck size={16} color={colors.primaryDark} />
              <Text style={styles.sectionHeadingNoBorder}>AI Risk Rating Assessment</Text>
            </View>
            {!dataLoaded ? <SkeletonLoader /> : (
              <View>
                <View style={styles.scoreSummaryRow}>
                  <Text style={styles.scoreText}>AgriScore: {farmerScore!.overallScore} / 100</Text>
                  <View style={[styles.badge, { backgroundColor: colors.primaryBg }]}>
                    <Text style={styles.badgeText}>Grade {farmerScore!.grade}</Text>
                  </View>
                </View>
                {[
                  { label: 'Crop Health (20%)', score: farmerScore!.cropHealth, color: colors.success },
                  { label: 'Yield Stability (20%)', score: farmerScore!.yieldStability, color: '#3B82F6' },
                  { label: 'Climate Risk (15%)', score: farmerScore!.climateRisk, color: '#8B5CF6' },
                  { label: 'Farming Practice (15%)', score: farmerScore!.farmingPractice, color: '#EC4899' },
                  { label: 'Financial Capability (20%)', score: farmerScore!.financialCapability, color: colors.accentDark },
                  { label: 'Trust & KYC (10%)', score: farmerScore!.trustVerification, color: '#06B6D4' },
                ].map((mod, i) => (
                  <View key={i} style={styles.modRow}>
                    <View style={styles.modLabelRow}>
                      <Text style={styles.modLabel}>{mod.label}</Text>
                      <Text style={styles.modVal}>{mod.score}%</Text>
                    </View>
                    <View style={styles.modProgressTrack}>
                      <View style={[styles.modProgressFill, { width: `${mod.score}%`, backgroundColor: mod.color }]} />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Scientific Climatology Card */}
          {dataLoaded && farmerKYC && (
            <View style={styles.sectionCard}>
              <View style={styles.cardHeaderRow}>
                <Globe size={16} color={colors.primaryDark} />
                <Text style={styles.sectionHeadingNoBorder}>Climatology & Water Risk</Text>
              </View>
              <View style={styles.auditGrid}>
                <View style={styles.auditRowItem}>
                  <Text style={styles.auditRowLabel}>GPS Coordinates:</Text>
                  <Text style={styles.auditRowVal}>{farmerKYC.gpsLat}°N, {farmerKYC.gpsLon}°E</Text>
                </View>
                <View style={styles.auditRowItem}>
                  <Text style={styles.auditRowLabel}>Weather Zone:</Text>
                  <Text style={[styles.auditRowVal, { color: (24 <= farmerKYC.gpsLat && farmerKYC.gpsLat <= 31 && 69 <= farmerKYC.gpsLon && farmerKYC.gpsLon <= 79) ? colors.error : colors.success, fontWeight: '700' }]}>
                    {(24 <= farmerKYC.gpsLat && farmerKYC.gpsLat <= 31 && 69 <= farmerKYC.gpsLon && farmerKYC.gpsLon <= 79) ? 'NW Drought Zone' : 'Standard Rainfall'}
                  </Text>
                </View>
                <View style={styles.auditRowItem}>
                  <Text style={styles.auditRowLabel}>Water Security:</Text>
                  <Text style={styles.auditRowVal}>{farmerKYC.irrigationType}</Text>
                </View>
              </View>
            </View>
          )}

          {/* Crop Disease Audit */}
          {dataLoaded && farmerKYC?.diseaseDetected && (
            <View style={styles.sectionCard}>
              <View style={styles.cardHeaderRow}>
                <Sprout size={16} color={colors.primaryDark} />
                <Text style={styles.sectionHeadingNoBorder}>Crop Disease Diagnostic</Text>
              </View>
              <View style={styles.diagMainRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.diagNameText}>{farmerKYC.diseaseDetected}</Text>
                </View>
                <View style={[styles.diagSevBadge, { backgroundColor: getSeverityColor(farmerKYC.diagnosticSeverity || 'LOW') + '20' }]}>
                  <Text style={[styles.diagSevText, { color: getSeverityColor(farmerKYC.diagnosticSeverity || 'LOW') }]}>
                    {farmerKYC.diagnosticSeverity}
                  </Text>
                </View>
              </View>
              <View style={styles.diagScoreMetrics}>
                <View style={styles.diagScoreBlock}>
                  <Text style={styles.diagMetricNum}>{farmerKYC.cropHealthScore}</Text>
                  <Text style={styles.diagMetricSub}>Health Score</Text>
                </View>
                <View style={styles.diagScoreBlock}>
                  <Text style={styles.diagMetricNum}>{farmerKYC.diagnosticConfidence}%</Text>
                  <Text style={styles.diagMetricSub}>AI Confidence</Text>
                </View>
              </View>
              <Text style={styles.diagDetailTitle}>Treatment:</Text>
              <Text style={styles.diagDetailText}>{farmerKYC.treatmentRecommendation || 'No action required.'}</Text>
            </View>
          )}

          {/* ═══ STAGE 2: AI Lender Assessment ════════════════════════════ */}
          {selectedApp.amount > 0 && (
            <>
              <View style={styles.stageTag}>
                <View style={[styles.stageNum, { backgroundColor: '#F0FDF4' }]}>
                  <Text style={[styles.stageNumText, { color: colors.success }]}>2</Text>
                </View>
                <Text style={styles.stageLabel}>AI Lender Assessment</Text>
              </View>

              {dataLoaded && aiRecommendation ? (
                <View style={styles.aiCard}>
                  <View style={styles.aiHeader}>
                    <Brain size={18} color={colors.primaryDark} />
                    <Text style={styles.aiHeaderTitle}>Automated Risk & Return Analysis</Text>
                  </View>

                  {/* AI Decision Banner */}
                  <View style={[styles.aiDecisionBanner, {
                    backgroundColor: aiRecommendation.decision === 'APPROVE' ? '#ECFDF5' :
                      aiRecommendation.decision === 'COUNTER-OFFER' ? '#FFFBEB' : '#FEF2F2',
                    borderColor: aiRecommendation.decision === 'APPROVE' ? '#BBF7D0' :
                      aiRecommendation.decision === 'COUNTER-OFFER' ? '#FDE68A' : '#FECACA',
                  }]}>
                    <Text style={[styles.aiDecisionText, {
                      color: aiRecommendation.decision === 'APPROVE' ? colors.success :
                        aiRecommendation.decision === 'COUNTER-OFFER' ? '#D97706' : colors.error,
                    }]}>
                      AI Recommendation: {aiRecommendation.decision}
                    </Text>
                    <Text style={styles.aiDecisionSub}>
                      Est. Default Probability: {aiRecommendation.defaultProbability}% | DTI: {aiRecommendation.dti}%
                    </Text>
                  </View>

                  {/* AI Terms Grid */}
                  <View style={styles.aiTermsGrid}>
                    <View style={styles.aiTermItem}>
                      <Banknote size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Max Loan Amount</Text>
                      <Text style={styles.aiTermValue}>₹{aiRecommendation.maxAmount.toLocaleString()}</Text>
                    </View>
                    <View style={styles.aiTermItem}>
                      <Percent size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Rate Range</Text>
                      <Text style={styles.aiTermValue}>{aiRecommendation.minRate}% – {aiRecommendation.maxRate}%</Text>
                    </View>
                    <View style={styles.aiTermItem}>
                      <Clock size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Rec. Tenure</Text>
                      <Text style={styles.aiTermValue}>{aiRecommendation.recTenure} Months</Text>
                    </View>
                    <View style={styles.aiTermItem}>
                      <TrendingUp size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Predicted ROI</Text>
                      <Text style={[styles.aiTermValue, { color: colors.success }]}>{aiRecommendation.recROI}%</Text>
                    </View>
                    <View style={styles.aiTermItem}>
                      <Calculator size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Est. EMI</Text>
                      <Text style={styles.aiTermValue}>₹{aiRecommendation.recEMI.toLocaleString()}</Text>
                    </View>
                    <View style={styles.aiTermItem}>
                      <Target size={14} color={colors.muted} />
                      <Text style={styles.aiTermLabel}>Approved Amt</Text>
                      <Text style={styles.aiTermValue}>₹{aiRecommendation.approvedAmount.toLocaleString()}</Text>
                    </View>
                  </View>

                  {/* Requested vs AI Limit comparison */}
                  {selectedApp.amount > aiRecommendation.maxAmount && (
                    <View style={styles.alertBanner}>
                      <AlertTriangle size={14} color={colors.error} />
                      <Text style={styles.alertBannerText}>
                        Requested ₹{selectedApp.amount.toLocaleString()} exceeds AI limit of ₹{aiRecommendation.maxAmount.toLocaleString()}
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity style={styles.autoApplyBtn} onPress={applyAITerms}>
                    <Zap size={14} color={colors.white} style={{ marginRight: 6 }} />
                    <Text style={styles.autoApplyBtnText}>Apply AI Recommended Terms</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.sectionCard}><SkeletonLoader /></View>
              )}

              {/* ═══ STAGE 3: Human Underwriting ════════════════════════════ */}
              <View style={styles.stageTag}>
                <View style={[styles.stageNum, { backgroundColor: '#FFF7ED' }]}>
                  <Text style={[styles.stageNumText, { color: '#EA580C' }]}>3</Text>
                </View>
                <Text style={styles.stageLabel}>Human Underwriting Review</Text>
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.cardHeaderRow}>
                  <UserCheck size={16} color={colors.primaryDark} />
                  <Text style={styles.sectionHeadingNoBorder}>Manual Terms Adjustment</Text>
                </View>

                {/* Editable fields */}
                <View style={styles.formRow}>
                  <View style={styles.formCol}>
                    <Text style={styles.inputLabel}>Loan Amount (₹)</Text>
                    <TextInput
                      style={styles.textInput}
                      keyboardType="numeric"
                      value={offeredAmount}
                      onChangeText={setOfferedAmount}
                    />
                  </View>
                  <View style={styles.formCol}>
                    <Text style={styles.inputLabel}>Interest Rate (% p.a.)</Text>
                    <TextInput
                      style={styles.textInput}
                      keyboardType="numeric"
                      value={offeredRate}
                      onChangeText={setOfferedRate}
                    />
                  </View>
                </View>

                <Text style={styles.inputLabel}>Offer Tenure (Months)</Text>
                <View style={styles.tenureRow}>
                  {TENURE_OPTIONS.map(t => (
                    <TouchableOpacity
                      key={t}
                      onPress={() => setOfferedTenure(String(t))}
                      style={[styles.tenureChip, parseInt(offeredTenure) === t && styles.tenureChipActive]}
                    >
                      <Text style={[styles.tenureChipText, parseInt(offeredTenure) === t && styles.tenureChipTextActive]}>
                        {t}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Live Projection Panel */}
                <View style={styles.projectionPanel}>
                  <Text style={styles.projectionTitle}>Live Projection</Text>
                  <View style={styles.projectionGrid}>
                    <View style={styles.projectionItem}>
                      <Text style={styles.projLabel}>Monthly EMI</Text>
                      <Text style={styles.projValue}>₹{liveEMI.toLocaleString()}</Text>
                    </View>
                    <View style={styles.projectionItem}>
                      <Text style={styles.projLabel}>Total Repayment</Text>
                      <Text style={styles.projValue}>₹{liveTotalRepayment.toLocaleString()}</Text>
                    </View>
                    <View style={styles.projectionItem}>
                      <Text style={styles.projLabel}>Total Interest</Text>
                      <Text style={[styles.projValue, { color: colors.success }]}>₹{liveTotalInterest.toLocaleString()}</Text>
                    </View>
                    <View style={styles.projectionItem}>
                      <Text style={styles.projLabel}>Lender ROI</Text>
                      <Text style={[styles.projValue, { color: colors.primaryDark, fontWeight: '900' }]}>{liveROI}%</Text>
                    </View>
                  </View>
                </View>

                <Text style={styles.inputLabel}>Underwriting Remarks</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  placeholder="Provide context or justification for the terms..."
                  multiline
                  numberOfLines={3}
                  value={remarks}
                  onChangeText={setRemarks}
                />
              </View>

              {/* ═══ STAGE 4: Decision Actions ══════════════════════════════ */}
              <View style={styles.stageTag}>
                <View style={[styles.stageNum, { backgroundColor: '#FEF2F2' }]}>
                  <Text style={[styles.stageNumText, { color: colors.error }]}>4</Text>
                </View>
                <Text style={styles.stageLabel}>Decision & Action</Text>
              </View>

              <View style={styles.sectionCard}>
                {/* Rejection reason dropdown */}
                {showRejectReasons && (
                  <View style={styles.rejectReasonContainer}>
                    <Text style={styles.inputLabel}>Rejection Reason *</Text>
                    {REJECTION_REASONS.map((reason, i) => (
                      <TouchableOpacity
                        key={i}
                        style={[styles.rejectReasonRow, rejectionReason === reason && styles.rejectReasonRowActive]}
                        onPress={() => setRejectionReason(reason)}
                      >
                        <View style={[styles.radioCircle, rejectionReason === reason && styles.radioCircleActive]} />
                        <Text style={[styles.rejectReasonText, rejectionReason === reason && { color: colors.error, fontWeight: '700' }]}>
                          {reason}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* Final terms summary */}
                <View style={styles.finalSummary}>
                  <Text style={styles.finalSummaryTitle}>Final Terms Summary</Text>
                  <View style={styles.finalRow}>
                    <Text style={styles.finalLabel}>Amount:</Text>
                    <Text style={styles.finalVal}>₹{(parseFloat(offeredAmount) || 0).toLocaleString()}</Text>
                  </View>
                  <View style={styles.finalRow}>
                    <Text style={styles.finalLabel}>Rate:</Text>
                    <Text style={styles.finalVal}>{offeredRate}% p.a.</Text>
                  </View>
                  <View style={styles.finalRow}>
                    <Text style={styles.finalLabel}>Tenure:</Text>
                    <Text style={styles.finalVal}>{offeredTenure} Months</Text>
                  </View>
                  <View style={styles.finalRow}>
                    <Text style={styles.finalLabel}>EMI:</Text>
                    <Text style={styles.finalVal}>₹{liveEMI.toLocaleString()}/mo</Text>
                  </View>
                  <View style={[styles.finalRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.finalLabel}>Lender ROI:</Text>
                    <Text style={[styles.finalVal, { color: colors.success, fontWeight: '800' }]}>{liveROI}%</Text>
                  </View>
                </View>

                {/* Action buttons */}
                <View style={styles.actionButtonsRow}>
                  <TouchableOpacity 
                    onPress={() => {
                      setShowRejectReasons(true);
                      handleActionApplication('REJECTED');
                    }}
                    disabled={isSaving}
                    style={[styles.actionBtn, styles.rejectBtn]}
                  >
                    <X size={16} color={colors.white} />
                    <Text style={styles.actionBtnText}>Reject</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    onPress={() => handleActionApplication('OFFERED')} 
                    disabled={isSaving}
                    style={[styles.actionBtn, styles.offerBtn]}
                  >
                    <Landmark size={16} color={colors.white} />
                    <Text style={styles.actionBtnText}>Counter-Offer</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    onPress={() => handleActionApplication('APPROVED')} 
                    disabled={isSaving}
                    style={[styles.actionBtn, styles.approveBtn]}
                  >
                    <Check size={16} color={colors.white} />
                    <Text style={styles.actionBtnText}>Approve</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          {/* No loan application state */}
          {selectedApp.amount <= 0 && (
            <View style={[styles.sectionCard, { alignItems: 'center', paddingVertical: 24 }]}>
              <Landmark size={32} color={colors.muted} />
              <Text style={[styles.subLabel, { marginTop: 12, marginBottom: 4 }]}>No Active Loan Application</Text>
              <Text style={{ fontSize: 12, color: colors.muted, textAlign: 'center', lineHeight: 18 }}>
                This farmer has onboarded but hasn't submitted a loan request.
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════════════════════
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  pipelineHeader: {
    padding: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderColor,
  },
  pipelineTitle: { fontSize: 16, fontWeight: '800', color: colors.charcoal },
  tabContainer: {
    flexDirection: 'row', marginTop: 12,
    backgroundColor: colors.lightGray, borderRadius: 8, padding: 3,
  },
  tabButton: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  activeTabButton: {
    backgroundColor: colors.white,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1, shadowRadius: 2, elevation: 1,
  },
  tabButtonText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  activeTabButtonText: { color: colors.primaryDark, fontWeight: '800' },
  listContent: { padding: 16, paddingBottom: 32 },
  loader: { marginVertical: 40 },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center', marginVertical: 40, fontStyle: 'italic' },
  appCard: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderColor,
    borderRadius: 14, padding: 14, marginBottom: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  appHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderBottomWidth: 1, borderBottomColor: colors.lightGray,
    paddingBottom: 8, marginBottom: 10,
  },
  farmerName: { fontSize: 14, fontWeight: '800', color: colors.charcoal },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  appRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  appCol: { flex: 1 },
  appLabel: { fontSize: 10, color: colors.muted, fontWeight: '500' },
  appValue: { fontSize: 13, fontWeight: '700', color: colors.charcoal, marginTop: 2 },
  inspectBtn: {
    flexDirection: 'row', backgroundColor: colors.primary,
    height: 38, borderRadius: 8, justifyContent: 'center', alignItems: 'center',
  },
  inspectBtnText: { color: colors.white, fontSize: 12, fontWeight: '700', marginLeft: 4 },
  auditContent: { padding: 16, paddingBottom: 40 },
  auditHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 16,
  },
  auditTitle: { fontSize: 18, fontWeight: '800', color: colors.charcoal },
  closeBtn: {
    padding: 6, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.borderColor, borderRadius: 8,
  },
  // Stage tags
  stageTag: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 10, marginTop: 6,
  },
  stageNum: {
    width: 24, height: 24, borderRadius: 12,
    justifyContent: 'center', alignItems: 'center', marginRight: 8,
  },
  stageNumText: { fontSize: 12, fontWeight: '800' },
  stageLabel: { fontSize: 13, fontWeight: '700', color: colors.charcoal },
  // Section card
  sectionCard: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderColor,
    borderRadius: 16, padding: 16, marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 8,
    borderBottomWidth: 1, borderBottomColor: colors.lightGray, paddingBottom: 8,
  },
  sectionHeadingNoBorder: { fontSize: 13, fontWeight: '800', color: colors.charcoal },
  auditFarmerName: { fontSize: 16, fontWeight: '800', color: colors.primaryDark, marginBottom: 10 },
  // Verify grid
  verifyGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4,
  },
  verifyRow: {
    flexDirection: 'row', alignItems: 'center', width: '48%', gap: 5,
    paddingVertical: 4,
  },
  verifyText: { fontSize: 11, fontWeight: '600' },
  kycDetailsGrid: { marginTop: 4 },
  kycRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  kycText: { fontSize: 12, color: colors.charcoal, marginLeft: 8 },
  kycDetailsDivider: { height: 1, backgroundColor: colors.lightGray, marginVertical: 12 },
  subLabel: { fontSize: 12, fontWeight: '700', color: colors.charcoal, marginBottom: 6 },
  metaRow: { fontSize: 12, color: colors.charcoalLight, marginBottom: 4, lineHeight: 16 },
  dtiRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 10, paddingVertical: 8, paddingHorizontal: 10,
    backgroundColor: colors.lightGray, borderRadius: 8,
    borderLeftWidth: 3,
  },
  dtiLabel: { fontSize: 12, fontWeight: '600', color: colors.charcoal },
  dtiValue: { fontSize: 14, fontWeight: '800' },
  // Score
  scoreSummaryRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 16,
  },
  scoreText: { fontSize: 15, fontWeight: '800', color: colors.charcoal },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '800', color: colors.primaryDark },
  modRow: { marginBottom: 10 },
  modLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  modLabel: { fontSize: 11, color: colors.muted, fontWeight: '500' },
  modVal: { fontSize: 11, fontWeight: '700', color: colors.charcoal },
  modProgressTrack: {
    height: 5, backgroundColor: colors.lightGray, borderRadius: 2.5, overflow: 'hidden',
  },
  modProgressFill: { height: '100%', borderRadius: 2.5 },
  // Audit grid
  auditGrid: { gap: 8 },
  auditRowItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  auditRowLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  auditRowVal: { fontSize: 12, color: colors.charcoal, fontWeight: '600', flex: 0.6, textAlign: 'right' },
  // Diag
  diagMainRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  diagNameText: { fontSize: 14, fontWeight: '800', color: colors.charcoal },
  diagSevBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  diagSevText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  diagScoreMetrics: {
    flexDirection: 'row', backgroundColor: colors.background,
    borderRadius: 10, padding: 10, marginBottom: 10, gap: 16,
  },
  diagScoreBlock: { flex: 1, alignItems: 'center' },
  diagMetricNum: { fontSize: 18, fontWeight: '800', color: colors.primaryDeep },
  diagMetricSub: { fontSize: 10, color: colors.muted, fontWeight: '600', marginTop: 2 },
  diagDetailTitle: { fontSize: 11, fontWeight: '700', color: colors.charcoal, marginTop: 6, marginBottom: 2 },
  diagDetailText: { fontSize: 12, color: colors.charcoalLight, lineHeight: 16 },
  // AI Card
  aiCard: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primaryLight,
    borderRadius: 16, padding: 16, marginBottom: 16,
  },
  aiHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderBottomWidth: 1, borderBottomColor: colors.lightGray,
    paddingBottom: 10, marginBottom: 12,
  },
  aiHeaderTitle: { fontSize: 13, fontWeight: '800', color: colors.charcoal },
  aiDecisionBanner: {
    borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14,
  },
  aiDecisionText: { fontSize: 14, fontWeight: '800' },
  aiDecisionSub: { fontSize: 11, color: colors.charcoalLight, marginTop: 4, fontWeight: '600' },
  aiTermsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12,
  },
  aiTermItem: {
    width: '31%', backgroundColor: colors.background,
    borderRadius: 10, padding: 10, alignItems: 'center', gap: 4,
  },
  aiTermLabel: { fontSize: 9, color: colors.muted, fontWeight: '600', textAlign: 'center' },
  aiTermValue: { fontSize: 13, fontWeight: '800', color: colors.charcoal },
  alertBanner: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FEE2E2',
    borderRadius: 8, padding: 10, marginBottom: 10, gap: 6,
  },
  alertBannerText: { fontSize: 11, color: colors.error, fontWeight: '600', flex: 1, lineHeight: 14 },
  autoApplyBtn: {
    flexDirection: 'row', backgroundColor: colors.primaryDark,
    borderRadius: 8, height: 40, justifyContent: 'center', alignItems: 'center',
  },
  autoApplyBtnText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  // Form
  formRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  formCol: { width: '48%' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: colors.charcoal, marginBottom: 6 },
  textInput: {
    backgroundColor: colors.lightGray, borderWidth: 1, borderColor: colors.borderColor,
    borderRadius: 8, paddingHorizontal: 12, height: 42, fontSize: 13, color: colors.charcoal,
  },
  textArea: { height: 70, paddingTop: 10, textAlignVertical: 'top', marginBottom: 12 },
  // Tenure selector
  tenureRow: {
    flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16,
  },
  tenureChip: {
    flex: 1, height: 38, borderRadius: 8,
    justifyContent: 'center', alignItems: 'center',
    backgroundColor: colors.lightGray, marginHorizontal: 3,
    borderWidth: 1, borderColor: colors.borderColor,
  },
  tenureChipActive: {
    backgroundColor: colors.primaryDark, borderColor: colors.primaryDark,
  },
  tenureChipText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  tenureChipTextActive: { color: colors.white },
  // Live projection
  projectionPanel: {
    backgroundColor: colors.primaryBg, borderWidth: 1, borderColor: colors.primaryLight,
    borderRadius: 12, padding: 14, marginBottom: 16,
  },
  projectionTitle: {
    fontSize: 12, fontWeight: '800', color: colors.primaryDark,
    marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5,
  },
  projectionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  projectionItem: {
    width: '47%', backgroundColor: colors.white,
    borderRadius: 8, padding: 10, borderWidth: 1, borderColor: colors.borderColor,
  },
  projLabel: { fontSize: 10, color: colors.muted, fontWeight: '600', marginBottom: 4 },
  projValue: { fontSize: 15, fontWeight: '800', color: colors.charcoal },
  // Reject reasons
  rejectReasonContainer: { marginBottom: 16 },
  rejectReasonRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.lightGray,
  },
  rejectReasonRowActive: { backgroundColor: '#FEF2F2', marginHorizontal: -4, paddingHorizontal: 4, borderRadius: 6 },
  radioCircle: {
    width: 16, height: 16, borderRadius: 8,
    borderWidth: 2, borderColor: colors.muted,
  },
  radioCircleActive: {
    borderColor: colors.error, backgroundColor: colors.error,
  },
  rejectReasonText: { fontSize: 12, color: colors.charcoal, fontWeight: '500' },
  // Final summary
  finalSummary: {
    backgroundColor: colors.background, borderRadius: 10,
    padding: 12, marginBottom: 16,
  },
  finalSummaryTitle: {
    fontSize: 12, fontWeight: '800', color: colors.charcoal,
    marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5,
  },
  finalRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.lightGray,
  },
  finalLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  finalVal: { fontSize: 12, fontWeight: '700', color: colors.charcoal },
  // Action buttons
  actionButtonsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  actionBtn: {
    flexDirection: 'row', height: 42, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1, shadowRadius: 2, elevation: 1,
  },
  rejectBtn: { flex: 0.28, backgroundColor: colors.error },
  offerBtn: { flex: 0.38, backgroundColor: '#3B82F6' },
  approveBtn: { flex: 0.28, backgroundColor: colors.success },
  actionBtnText: { color: colors.white, fontSize: 11, fontWeight: '700', marginLeft: 4 },
});
