// 我的栏目页面：展示数据概览、数据备份（导出 / 导入）、清空本机数据、应用信息与检查更新入口，并承载更新弹窗；导入与清空需二次确认，数据由外部传入并通过回调修改，不直接读写存储。
import { useMemo, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  formatBackupExportedAt,
  formatBackupStatsBrief,
  type BackupFile,
  type BackupSummary,
} from '../backup';
import { exportBackup, pickBackupFile } from '../backupIO';
import { APP_NAME, APP_VERSION } from '../config';
import type { DietData } from '../diet';
import type { FoodItem } from '../foods';
import { usePressScaleValue, useReduceMotion } from '../motion';
import type { RecordsMap } from '../records';
import { calculateHealthStats, type HealthStats } from '../stats';
import { withAlpha, type ThemeColors } from '../theme';
import type { AppUpdateController } from '../useAppUpdate';
import { useTheme } from '../useTheme';
import { ConfirmModal } from './ConfirmModal';
import { UpdateModal } from './UpdateModal';

const APP_ICON = require('../../assets/icon.png');

type MineScreenProps = {
  records: RecordsMap;
  dietData: DietData;
  foods: FoodItem[];
  today: string;
  update: AppUpdateController;
  onImport: (data: BackupFile['data']) => Promise<void>;
  onClear: () => Promise<void>;
};

type MineStyles = ReturnType<typeof createStyles>;

type PendingAction =
  | { kind: 'import'; backup: BackupFile; summary: BackupSummary; filename: string }
  | { kind: 'clear' };

type BusyKind = 'export' | 'pick' | 'import' | 'clear' | null;

type StatusMessage = {
  kind: 'success' | 'error';
  text: string;
};

type ActionButtonProps = {
  testID: string;
  label: string;
  variant: 'primary' | 'secondary' | 'danger';
  disabled: boolean;
  reduceMotion: boolean;
  styles: MineStyles;
  onPress: () => void;
};

function ActionButton({
  testID,
  label,
  variant,
  disabled,
  reduceMotion,
  styles,
  onPress,
}: ActionButtonProps) {
  const { scale, onPressIn, onPressOut } = usePressScaleValue(0.98, reduceMotion);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.buttonPressable}
    >
      <Animated.View
        testID={`${testID}-surface`}
        style={[
          styles.buttonBase,
          variant === 'primary'
            ? styles.buttonPrimary
            : variant === 'danger'
              ? styles.buttonDanger
              : styles.buttonSecondary,
          disabled && styles.buttonDisabled,
          { transform: [{ scale }] },
        ]}
      >
        <Text
          style={[
            styles.buttonText,
            variant === 'primary'
              ? styles.buttonPrimaryText
              : variant === 'danger'
                ? styles.buttonDangerText
                : styles.buttonSecondaryText,
          ]}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

type StatTileProps = {
  testID: string;
  label: string;
  value: number;
  unit: string;
  styles: MineStyles;
};

function StatTile({ testID, label, value, unit, styles }: StatTileProps) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={styles.statValueRow}>
        <Text testID={testID} style={styles.statValue}>
          {value}
        </Text>
        <Text style={styles.statUnit}>{unit}</Text>
      </View>
    </View>
  );
}

export function MineScreen({
  records,
  dietData,
  foods,
  today,
  update,
  onImport,
  onClear,
}: MineScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [busyKind, setBusyKind] = useState<BusyKind>(null);
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const busy = busyKind !== null;
  const {
    scale: updateButtonScale,
    onPressIn: handleUpdatePressIn,
    onPressOut: handleUpdatePressOut,
  } = usePressScaleValue(0.97, reduceMotion);

  const stats: HealthStats = useMemo(
    () => calculateHealthStats(records, dietData, foods),
    [records, dietData, foods],
  );
  const rangeText =
    stats.earliestDate && stats.latestDate
      ? stats.earliestDate === stats.latestDate
        ? stats.earliestDate
        : `${stats.earliestDate} 至 ${stats.latestDate}`
      : '暂无记录';

  const handleExport = async () => {
    if (busy) return;
    setStatus(null);
    setBusyKind('export');
    const result = await exportBackup();
    setBusyKind(null);
    if (!result.ok) {
      setStatus({ kind: 'error', text: result.message });
      return;
    }
    const text =
      result.method === 'download'
        ? `已下载备份文件 ${result.filename}`
        : result.method === 'share'
          ? `已导出备份文件 ${result.filename}`
          : `备份文件已生成：${result.filename}`;
    setStatus({ kind: 'success', text });
  };

  const handlePick = async () => {
    if (busy) return;
    setStatus(null);
    setBusyKind('pick');
    const result = await pickBackupFile(today);
    setBusyKind(null);
    if (result.status === 'canceled') return;
    if (result.status === 'error') {
      setStatus({ kind: 'error', text: result.message });
      return;
    }
    setPending({
      kind: 'import',
      backup: result.backup,
      summary: result.summary,
      filename: result.filename,
    });
  };

  const runImport = async (item: Extract<PendingAction, { kind: 'import' }>) => {
    setBusyKind('import');
    try {
      await onImport(item.backup.data);
      const importedStats = calculateHealthStats(
        item.backup.data.records,
        item.backup.data.diet,
        item.backup.data.foods,
      );
      setStatus({ kind: 'success', text: `导入成功：${formatBackupStatsBrief(importedStats)}` });
    } catch (error) {
      console.warn('[Qoder] 导入数据失败', error);
      setStatus({ kind: 'error', text: '导入失败，请重试' });
    }
    setBusyKind(null);
  };

  const runClear = async () => {
    setBusyKind('clear');
    try {
      await onClear();
      setStatus({ kind: 'success', text: '已清空本机全部数据' });
    } catch (error) {
      console.warn('[Qoder] 清空数据失败', error);
      setStatus({ kind: 'error', text: '清空失败，请重试' });
    }
    setBusyKind(null);
  };

  const handleConfirmPending = () => {
    const item = pending;
    if (!item) return;
    setPending(null);
    if (item.kind === 'import') {
      void runImport(item);
    } else {
      void runClear();
    }
  };

  const exportLabel = busyKind === 'export' ? '导出中…' : '导出数据';
  const importLabel = busyKind === 'pick' ? '读取中…' : busyKind === 'import' ? '导入中…' : '导入数据';
  const clearLabel = busyKind === 'clear' ? '清空中…' : '清空本机数据';
  const updateAvailable = update.manifest !== null;
  const checkingUpdate = update.stage === 'checking';
  const updateButtonLabel = updateAvailable ? '查看更新' : checkingUpdate ? '检查中…' : '检查更新';
  const updateButtonDisabled = checkingUpdate && !updateAvailable;
  const updateStatus = update.status;

  return (
    <>
      <ScrollView
        testID="mine-screen"
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View testID="mine-profile-card" style={[styles.card, styles.profileCard]}>
          <Image source={APP_ICON} style={styles.appIcon} accessibilityIgnoresInvertColors />
          <View style={styles.brandText}>
            <Text testID="mine-brand-name" style={styles.brandName}>
              {APP_NAME}
            </Text>
            <Text style={styles.brandSubtitle}>本地健康打卡 · 无需账号</Text>
          </View>
        </View>

        <View testID="mine-stats-card" style={styles.card}>
          <Text style={styles.sectionTitle}>数据概览</Text>
          <View style={styles.statsRow}>
            <StatTile
              testID="mine-stat-checkin"
              label="打卡天数"
              value={stats.checkinDays}
              unit="天"
              styles={styles}
            />
            <StatTile
              testID="mine-stat-weight"
              label="体重记录"
              value={stats.weightCount}
              unit="条"
              styles={styles}
            />
          </View>
          <View style={[styles.statsRow, styles.statsRowSecond]}>
            <StatTile
              testID="mine-stat-meal"
              label="饮食餐次"
              value={stats.mealCount}
              unit="餐"
              styles={styles}
            />
            <StatTile
              testID="mine-stat-food"
              label="自定义食物"
              value={stats.foodCount}
              unit="个"
              styles={styles}
            />
          </View>
          <View style={styles.rangeRow}>
            <Text style={styles.rangeLabel}>记录日期</Text>
            <Text testID="mine-stat-range" style={styles.rangeValue}>
              {rangeText}
            </Text>
          </View>
        </View>

        <View testID="mine-backup-card" style={styles.card}>
          <Text style={styles.sectionTitle}>数据备份</Text>
          <Text style={styles.sectionDesc}>
            把全部数据导出为 JSON 备份文件保存，换机或重装后可导入恢复。
          </Text>
          <View style={styles.buttonGroup}>
            <ActionButton
              testID="mine-export-button"
              label={exportLabel}
              variant="primary"
              disabled={busy}
              reduceMotion={reduceMotion}
              styles={styles}
              onPress={() => void handleExport()}
            />
            <ActionButton
              testID="mine-import-button"
              label={importLabel}
              variant="secondary"
              disabled={busy}
              reduceMotion={reduceMotion}
              styles={styles}
              onPress={() => void handlePick()}
            />
          </View>
          {status ? (
            <Text
              testID="mine-status"
              accessibilityLiveRegion="polite"
              style={[styles.status, status.kind === 'error' ? styles.statusError : styles.statusSuccess]}
            >
              {status.text}
            </Text>
          ) : null}
          <Text style={styles.note}>导入会覆盖本机现有数据，建议先导出备份。</Text>
        </View>

        <View testID="mine-danger-card" style={styles.card}>
          <Text style={styles.sectionTitle}>数据管理</Text>
          <Text style={styles.sectionDesc}>
            删除本机上的全部打卡记录、饮食记录、自定义食物与设置，操作无法撤销。
          </Text>
          <View style={styles.buttonGroup}>
            <ActionButton
              testID="mine-clear-button"
              label={clearLabel}
              variant="danger"
              disabled={busy}
              reduceMotion={reduceMotion}
              styles={styles}
              onPress={() => {
                if (busy) return;
                setStatus(null);
                setPending({ kind: 'clear' });
              }}
            />
          </View>
        </View>

        <View testID="mine-about-card" style={styles.card}>
          <Text style={styles.sectionTitle}>关于</Text>
          <View style={styles.aboutRows}>
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>应用名称</Text>
              <Text testID="mine-about-name" style={styles.aboutValue}>
                {APP_NAME}
              </Text>
            </View>
            <View style={styles.aboutDivider} />
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>版本</Text>
              <View style={styles.versionActions}>
                <Text testID="mine-version" style={styles.aboutValue}>
                  {APP_VERSION}
                </Text>
                <Pressable
                  testID="mine-check-update"
                  accessibilityRole="button"
                  accessibilityLabel={updateButtonLabel}
                  accessibilityState={{ disabled: updateButtonDisabled }}
                  disabled={updateButtonDisabled}
                  onPress={update.checkManually}
                  onPressIn={updateButtonDisabled ? undefined : handleUpdatePressIn}
                  onPressOut={updateButtonDisabled ? undefined : handleUpdatePressOut}
                >
                  <Animated.View
                    style={[
                      styles.updateButton,
                      updateAvailable && styles.updateButtonActive,
                      updateButtonDisabled && styles.updateButtonDisabled,
                      { transform: [{ scale: updateButtonScale }] },
                    ]}
                  >
                    <Text
                      style={[
                        styles.updateButtonText,
                        updateAvailable && styles.updateButtonTextActive,
                      ]}
                    >
                      {updateButtonLabel}
                    </Text>
                  </Animated.View>
                </Pressable>
              </View>
            </View>
            <View style={styles.aboutDivider} />
            <View style={styles.aboutRow}>
              <Text style={styles.aboutLabel}>数据存储</Text>
              <Text style={styles.aboutValue}>仅保存在本机</Text>
            </View>
          </View>
          {updateStatus ? (
            <Text
              testID="mine-update-status"
              accessibilityLiveRegion="polite"
              style={[
                styles.updateStatus,
                updateStatus.kind === 'error'
                  ? styles.statusError
                  : updateStatus.kind === 'success'
                    ? styles.statusSuccess
                    : styles.updateStatusInfo,
              ]}
            >
              {updateStatus.text}
            </Text>
          ) : null}
          <Text style={styles.aboutNote}>
            所有健康数据只保存在当前设备，不会上传网络。检查更新时仅从 GitHub
            获取更新清单和安装包，不包含任何个人数据。卸载应用或清除应用数据前，请先导出备份。
          </Text>
        </View>
      </ScrollView>

      {pending?.kind === 'import' ? (
        <ConfirmModal
          testIDPrefix="mine-import-confirm"
          title="导入备份数据"
          message="导入会覆盖本机现有的全部数据，且无法撤销。"
          details={[
            { label: '来源文件', value: pending.filename },
            { label: '导出时间', value: formatBackupExportedAt(pending.summary.exportedAt) ?? '未知' },
            { label: '备份内容', value: formatBackupStatsBrief(pending.summary) },
          ]}
          cancelLabel="取消"
          confirmLabel="覆盖并导入"
          destructive
          onCancel={() => setPending(null)}
          onConfirm={handleConfirmPending}
        />
      ) : null}

      {pending?.kind === 'clear' ? (
        <ConfirmModal
          testIDPrefix="mine-clear-confirm"
          title="清空本机数据"
          message="将删除本机上的全部打卡记录、饮食记录、自定义食物与设置，且无法恢复。建议先导出备份。"
          cancelLabel="取消"
          confirmLabel="确认清空"
          destructive
          onCancel={() => setPending(null)}
          onConfirm={handleConfirmPending}
        />
      ) : null}

      {update.modalVisible && update.manifest ? (
        <UpdateModal
          manifest={update.manifest}
          stage={update.stage}
          progress={update.progress}
          errorMessage={update.errorMessage}
          errorAction={update.errorAction}
          androidInstallSupported={update.androidInstallSupported}
          onClose={update.closeModal}
          onDownload={update.startDownload}
          onCancelDownload={update.cancelDownload}
          onInstall={update.installApk}
          onOpenPermissionSettings={update.openPermissionSettings}
        />
      ) : null}
    </>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    content: {
      gap: 16,
      paddingBottom: 16,
    },
    card: {
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 20,
      paddingVertical: 20,
      backgroundColor: colors.surface,
    },
    profileCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    appIcon: {
      width: 56,
      height: 56,
      borderRadius: 14,
      backgroundColor: colors.headerSurface,
    },
    brandText: {
      flex: 1,
      minWidth: 0,
    },
    brandName: {
      fontSize: 21,
      lineHeight: 27,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    brandSubtitle: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    sectionTitle: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    sectionDesc: {
      marginTop: 6,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textMuted,
    },
    statsRow: {
      marginTop: 14,
      flexDirection: 'row',
      gap: 10,
    },
    statsRowSecond: {
      marginTop: 10,
    },
    statTile: {
      flex: 1,
      minWidth: 0,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: colors.inputBackground,
    },
    statLabel: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    statValueRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    statValue: {
      fontSize: 26,
      lineHeight: 32,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    statUnit: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    rangeRow: {
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    rangeLabel: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    rangeValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '500',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    buttonGroup: {
      marginTop: 16,
      gap: 10,
    },
    buttonPressable: {
      width: '100%',
    },
    buttonBase: {
      minHeight: 48,
      borderRadius: 12,
      paddingHorizontal: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonPrimary: {
      backgroundColor: colors.accent,
    },
    buttonSecondary: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
    },
    buttonDanger: {
      borderWidth: 1,
      borderColor: withAlpha(colors.danger, 0.45),
      backgroundColor: colors.inputBackground,
    },
    buttonDisabled: {
      opacity: 0.55,
    },
    buttonText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
    },
    buttonPrimaryText: {
      color: colors.accentText,
    },
    buttonSecondaryText: {
      color: colors.textPrimary,
    },
    buttonDangerText: {
      color: colors.danger,
    },
    status: {
      marginTop: 12,
      fontSize: 13,
      lineHeight: 19,
    },
    statusSuccess: {
      color: colors.accent,
    },
    statusError: {
      color: colors.danger,
    },
    note: {
      marginTop: 10,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    aboutRows: {
      marginTop: 8,
    },
    aboutRow: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    aboutDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    aboutLabel: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    aboutValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '500',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    versionActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    updateButton: {
      minHeight: 32,
      borderRadius: 16,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.45),
      backgroundColor: withAlpha(colors.accent, 0.12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    updateButtonActive: {
      borderColor: colors.accent,
      backgroundColor: colors.accent,
    },
    updateButtonDisabled: {
      opacity: 0.55,
    },
    updateButtonText: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
      color: colors.accent,
    },
    updateButtonTextActive: {
      color: colors.accentText,
    },
    updateStatus: {
      marginTop: 10,
      fontSize: 13,
      lineHeight: 19,
    },
    updateStatusInfo: {
      color: colors.info,
    },
    aboutNote: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
  });
}
