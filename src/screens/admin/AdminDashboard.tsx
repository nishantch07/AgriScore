import React, { useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { useLoanStore } from '../../store/useLoanStore';
import { colors } from '../../theme/colors';
import {
  BarChart3, Users, Landmark, AlertTriangle, ShieldCheck, LogOut, ChevronRight,
  TrendingUp, Percent, PieChart, Activity, Clock, CheckCircle, XCircle, Send
} from 'lucide-react-native';

export default function AdminDashboard({ navigation }: any) {
  const { logout, user } = useAuthStore();
  const { adminStats, fetchAdminStats, fetchAllApplications, isLoading, resetLoanStore } = useLoanStore();

  const handleRefresh = async () => {
    await fetchAdminStats();
    await fetchAllApplications();
  };

  useEffect(() => {
    fetchAdminStats();
    fetchAllApplications();
  }, []);

  const handleLogout = async () => {
    resetLoanStore();
    await logout();
  };

  if (isLoading && !adminStats) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const stats = adminStats as any;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING': return colors.warning;
      case 'OFFERED': return '#3B82F6';
      case 'APPROVED': return colors.success;
      case 'REJECTED': return colors.error;
      case 'DISBURSED': return '#8B5CF6';
      default: return colors.muted;
    }
  };

  const riskDist = stats?.riskDistribution || { low: 0, medium: 0, high: 0 };
  const totalRiskCount = riskDist.low + riskDist.medium + riskDist.high;

  return (
    <ScrollView 
      style={styles.container}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={handleRefresh} colors={[colors.primary]} />}
      contentContainerStyle={styles.contentContainer}
    >
      {/* Admin Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.roleText}>Lender Operations Console</Text>
          <Text style={styles.emailText}>{user?.email}</Text>
        </View>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <LogOut size={20} color={colors.error} />
        </TouchableOpacity>
      </View>

      {/* Primary KPI Cards Grid (2x2) */}
      <Text style={styles.sectionTitle}>Portfolio Overview</Text>
      
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <View style={[styles.iconBox, { backgroundColor: colors.primaryBg }]}>
            <Users size={20} color={colors.primaryDark} />
          </View>
          <Text style={styles.statVal}>{stats?.totalRegistered || 0}</Text>
          <Text style={styles.statLabel}>Registered Farmers</Text>
        </View>

        <View style={styles.statCard}>
          <View style={[styles.iconBox, { backgroundColor: '#EFF6FF' }]}>
            <ShieldCheck size={20} color="#2563EB" />
          </View>
          <Text style={styles.statVal}>{stats?.averageCreditScore || 0}</Text>
          <Text style={styles.statLabel}>Avg AgriScore (0-100)</Text>
        </View>

        <View style={styles.statCard}>
          <View style={[styles.iconBox, { backgroundColor: '#FFF7ED' }]}>
            <AlertTriangle size={20} color="#EA580C" />
          </View>
          <Text style={styles.statVal}>{stats?.pendingApplications || 0}</Text>
          <Text style={styles.statLabel}>Pending Audits</Text>
        </View>

        <View style={styles.statCard}>
          <View style={[styles.iconBox, { backgroundColor: '#F0FDF4' }]}>
            <Landmark size={20} color={colors.success} />
          </View>
          <Text style={styles.statVal}>₹{((stats?.totalDisbursed || 0) / 1000).toFixed(0)}K</Text>
          <Text style={styles.statLabel}>Total Disbursed</Text>
        </View>
      </View>

      {/* Secondary KPI Row — Financial Performance */}
      <Text style={styles.sectionTitle}>Financial Performance</Text>
      <View style={styles.kpiRow}>
        <View style={styles.kpiChip}>
          <View style={[styles.kpiIcon, { backgroundColor: '#ECFDF5' }]}>
            <CheckCircle size={14} color={colors.success} />
          </View>
          <View>
            <Text style={styles.kpiValue}>{stats?.approvalRate || 0}%</Text>
            <Text style={styles.kpiLabel}>Approval Rate</Text>
          </View>
        </View>
        <View style={styles.kpiChip}>
          <View style={[styles.kpiIcon, { backgroundColor: '#EFF6FF' }]}>
            <TrendingUp size={14} color="#2563EB" />
          </View>
          <View>
            <Text style={styles.kpiValue}>{stats?.averageROI || 0}%</Text>
            <Text style={styles.kpiLabel}>Avg ROI (p.a.)</Text>
          </View>
        </View>
        <View style={styles.kpiChip}>
          <View style={[styles.kpiIcon, { backgroundColor: '#FEF2F2' }]}>
            <AlertTriangle size={14} color={colors.error} />
          </View>
          <View>
            <Text style={styles.kpiValue}>{stats?.npaRatio || 0}%</Text>
            <Text style={styles.kpiLabel}>NPA Ratio</Text>
          </View>
        </View>
      </View>

      {/* Risk Distribution Card */}
      <View style={styles.riskCard}>
        <View style={styles.riskHeader}>
          <PieChart size={16} color={colors.primaryDark} />
          <Text style={styles.riskTitle}>Farmer Risk Distribution</Text>
        </View>
        
        {/* Visual bar */}
        {totalRiskCount > 0 ? (
          <View style={styles.riskBarContainer}>
            <View style={[styles.riskBarSegment, { flex: riskDist.low, backgroundColor: colors.success, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 }]} />
            <View style={[styles.riskBarSegment, { flex: riskDist.medium, backgroundColor: colors.warning }]} />
            <View style={[styles.riskBarSegment, { flex: riskDist.high, backgroundColor: colors.error, borderTopRightRadius: 6, borderBottomRightRadius: 6 }]} />
          </View>
        ) : (
          <View style={[styles.riskBarContainer, { backgroundColor: colors.lightGray, borderRadius: 6 }]} />
        )}
        
        <View style={styles.riskLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
            <Text style={styles.legendText}>Low Risk ({riskDist.low})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
            <Text style={styles.legendText}>Medium ({riskDist.medium})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.error }]} />
            <Text style={styles.legendText}>High ({riskDist.high})</Text>
          </View>
        </View>
      </View>

      {/* Pipeline Status Summary */}
      <View style={styles.pipelineSummary}>
        <Text style={styles.pipelineSummaryTitle}>Pipeline Status</Text>
        <View style={styles.pipelineStatusRow}>
          {[
            { label: 'Pending', count: stats?.pendingApplications || 0, color: colors.warning, icon: <Clock size={12} color={colors.warning} /> },
            { label: 'Offered', count: stats?.offeredApplications || 0, color: '#3B82F6', icon: <Send size={12} color="#3B82F6" /> },
            { label: 'Approved', count: stats?.approvedApplications || 0, color: colors.success, icon: <CheckCircle size={12} color={colors.success} /> },
            { label: 'Rejected', count: stats?.rejectedApplications || 0, color: colors.error, icon: <XCircle size={12} color={colors.error} /> },
          ].map((item, i) => (
            <View key={i} style={styles.pipelineStatusItem}>
              {item.icon}
              <Text style={[styles.pipelineStatusCount, { color: item.color }]}>{item.count}</Text>
              <Text style={styles.pipelineStatusLabel}>{item.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Verification Pipeline CTA Card */}
      <View style={styles.pipelineCard}>
        <View style={styles.pipelineInfo}>
          <Text style={styles.pipelineTitle}>Verification & Underwriting Pipeline</Text>
          <Text style={styles.pipelineDesc}>Inspect KYC profiles, review AI credit assessments, adjust ROI and loan terms, and action pending applications through the full underwriting workflow.</Text>
        </View>
        <TouchableOpacity 
          onPress={() => navigation.navigate('VerificationPipeline')} 
          style={styles.pipelineBtn}
        >
          <Text style={styles.pipelineBtnText}>Enter Pipeline</Text>
          <ChevronRight size={18} color={colors.white} />
        </TouchableOpacity>
      </View>

      {/* Recent Activity Feed */}
      {stats?.recentActivity && stats.recentActivity.length > 0 && (
        <View style={styles.activityCard}>
          <View style={styles.activityHeader}>
            <Activity size={16} color={colors.primaryDark} />
            <Text style={styles.activityTitle}>Recent Loan Activity</Text>
          </View>
          {stats.recentActivity.map((item: any, i: number) => (
            <View key={item.id || i} style={[styles.activityRow, i === stats.recentActivity.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activityName}>{item.farmerName}</Text>
                <Text style={styles.activityAmount}>₹{item.amount.toLocaleString()} @ {item.rate}%</Text>
              </View>
              <View style={[styles.activityBadge, { backgroundColor: getStatusColor(item.status) + '15' }]}>
                <Text style={[styles.activityBadgeText, { color: getStatusColor(item.status) }]}>{item.status}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* System Status */}
      <View style={styles.systemCard}>
        <Text style={styles.systemTitle}>System Status</Text>
        <View style={styles.systemRow}>
          <Text style={styles.systemLabel}>Lender Nodes Connected</Text>
          <Text style={styles.systemVal}>{stats?.activeLendersCount || 4} Active</Text>
        </View>
        <View style={styles.systemRow}>
          <Text style={styles.systemLabel}>Risk/Rejected Flags</Text>
          <Text style={[styles.systemVal, { color: colors.error }]}>{stats?.systemRiskFlagCount || 0} Flags</Text>
        </View>
        <View style={styles.systemRow}>
          <Text style={styles.systemLabel}>AI ML Scoring Engine</Text>
          <Text style={[styles.systemVal, { color: colors.success }]}>Online</Text>
        </View>
        <View style={[styles.systemRow, { borderBottomWidth: 0 }]}>
          <Text style={styles.systemLabel}>Total Loan Volume</Text>
          <Text style={styles.systemVal}>₹{(stats?.totalLoanVolume || 0).toLocaleString()}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  roleText: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  emailText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.charcoal,
    marginTop: 2,
  },
  logoutBtn: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.charcoal,
    marginBottom: 12,
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  statVal: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.charcoal,
  },
  statLabel: {
    fontSize: 10,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 3,
  },
  // Secondary KPI row
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  kpiChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 12,
    padding: 10,
    marginHorizontal: 3,
  },
  kpiIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.charcoal,
  },
  kpiLabel: {
    fontSize: 9,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 1,
  },
  // Risk distribution
  riskCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  riskHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  riskTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.charcoal,
  },
  riskBarContainer: {
    flexDirection: 'row',
    height: 12,
    marginBottom: 10,
    overflow: 'hidden',
  },
  riskBarSegment: {
    height: '100%',
  },
  riskLegend: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 5,
  },
  legendText: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '600',
  },
  // Pipeline summary
  pipelineSummary: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  pipelineSummaryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.charcoal,
    marginBottom: 12,
  },
  pipelineStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  pipelineStatusItem: {
    alignItems: 'center',
    gap: 4,
  },
  pipelineStatusCount: {
    fontSize: 18,
    fontWeight: '800',
  },
  pipelineStatusLabel: {
    fontSize: 10,
    color: colors.muted,
    fontWeight: '600',
  },
  // Pipeline CTA
  pipelineCard: {
    backgroundColor: colors.primaryDeep,
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  pipelineInfo: {
    marginBottom: 16,
  },
  pipelineTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.white,
  },
  pipelineDesc: {
    fontSize: 12,
    color: colors.primaryLight,
    lineHeight: 18,
    marginTop: 6,
    opacity: 0.9,
  },
  pipelineBtn: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    height: 46,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pipelineBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginRight: 4,
  },
  // Activity feed
  activityCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
    paddingBottom: 8,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.charcoal,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  activityName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.charcoal,
  },
  activityAmount: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  activityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  activityBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  // System status
  systemCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderColor,
    borderRadius: 16,
    padding: 16,
  },
  systemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.charcoal,
    marginBottom: 12,
  },
  systemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  systemLabel: {
    fontSize: 12,
    color: colors.muted,
    fontWeight: '500',
  },
  systemVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.charcoal,
  },
});
