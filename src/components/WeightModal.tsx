// 体重输入弹窗：校验并提交某一天的体重（斤）；不直接读写存储。由父组件按需挂载（key 为日期），关闭即卸载。
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatWeight, parseWeightInput } from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type WeightModalProps = {
  dateLabel: string;
  initialWeight?: number;
  onCancel: () => void;
  onSave: (weight: number) => void;
  onClear: () => void;
};

export function WeightModal({ dateLabel, initialWeight, onCancel, onSave, onClear }: WeightModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [text, setText] = useState(initialWeight === undefined ? '' : formatWeight(initialWeight));
  const [error, setError] = useState('');

  const handleSave = () => {
    const weight = parseWeightInput(text);
    if (weight === null) {
      setError('请输入 0.1 - 999.9 之间的体重，可保留一位小数');
      return;
    }
    onSave(weight);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="关闭弹窗" />
        <View style={styles.card}>
          <Text style={styles.title}>记录体重（斤）</Text>
          <Text style={styles.subtitle}>{dateLabel}</Text>
          <TextInput
            testID="weight-input"
            style={styles.input}
            value={text}
            onChangeText={(value) => {
              setText(value);
              if (error) setError('');
            }}
            placeholder="例如 152.5"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={handleSave}
            maxLength={5}
            autoFocus
            selectTextOnFocus
            accessibilityLabel="体重（斤）"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            {initialWeight !== undefined ? (
              <Pressable
                testID="weight-clear"
                accessibilityRole="button"
                onPress={onClear}
                style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
              >
                <Text style={styles.clearText}>清除</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <View style={styles.rightActions}>
              <Pressable
                testID="weight-cancel"
                accessibilityRole="button"
                onPress={onCancel}
                style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>取消</Text>
              </Pressable>
              <Pressable
                testID="weight-save"
                accessibilityRole="button"
                onPress={handleSave}
                style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
              >
                <Text style={styles.saveText}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      backgroundColor: colors.backdrop,
    },
    card: {
      width: '100%',
      maxWidth: 320,
      borderRadius: 18,
      padding: 20,
      backgroundColor: colors.headerSurface,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 13,
      color: colors.textMuted,
    },
    input: {
      marginTop: 16,
      height: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
      fontSize: 24,
      fontWeight: '600',
      color: colors.textPrimary,
      textAlign: 'center',
    },
    error: {
      marginTop: 10,
      fontSize: 12,
      color: colors.danger,
    },
    actions: {
      marginTop: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    textButton: {
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
    },
    clearText: {
      fontSize: 14,
      color: colors.danger,
    },
    cancelText: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    saveButton: {
      paddingVertical: 10,
      paddingHorizontal: 22,
      borderRadius: 10,
      backgroundColor: colors.accent,
    },
    saveText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.accentText,
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
