// 食物栏目页面：提供自定义食物表单（名称与每 100 g 的蛋白质/碳水/脂肪克数）及已添加食物列表，支持添加、编辑、删除与校验；数据由外部传入并回调修改，不直接读写存储。
import { useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  Animated,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScrollViewInstance, TextInputInstance } from 'react-native';
import {
  FOOD_BASIS_LABEL,
  FOOD_NAME_MAX_LENGTH,
  foodToDraft,
  formatFoodMacros,
  parseFoodNutrientInput,
  validateFoodDraft,
  type FoodFields,
  type FoodItem,
} from '../foods';
import { MACRO_KEYS, MACRO_LABELS, type MacroKey } from '../macros';
import { useFocusBorder, usePressScaleValue, useReduceMotion } from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type FoodScreenProps = {
  foods: FoodItem[];
  onAdd: (fields: FoodFields) => void;
  onUpdate: (id: string, fields: FoodFields) => void;
  onDelete: (id: string) => void;
};

type FoodStyles = ReturnType<typeof createStyles>;

const EMPTY_NUTRIENTS: Record<MacroKey, string> = { protein: '', carbs: '', fat: '' };

type NutrientFieldProps = {
  nutrientKey: MacroKey;
  value: string;
  invalid: boolean;
  reduceMotion: boolean;
  styles: FoodStyles;
  colors: ThemeColors;
  inputRef: RefObject<TextInputInstance | null>;
  onChangeText: (value: string) => void;
  onSubmitEditing: () => void;
};

function NutrientField({
  nutrientKey,
  value,
  invalid,
  reduceMotion,
  styles,
  colors,
  inputRef,
  onChangeText,
  onSubmitEditing,
}: NutrientFieldProps) {
  const [focused, setFocused] = useState(false);
  const borderColor = useFocusBorder(colors, focused, invalid, reduceMotion);

  return (
    <View style={styles.nutrientField}>
      <Text style={styles.nutrientLabel}>{MACRO_LABELS[nutrientKey]}</Text>
      <Animated.View style={[styles.nutrientInputFrame, { borderColor }]}>
        <TextInput
          ref={inputRef}
          testID={`food-${nutrientKey}-input`}
          style={styles.nutrientInput}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          returnKeyType={nutrientKey === 'fat' ? 'done' : 'next'}
          onSubmitEditing={onSubmitEditing}
          maxLength={6}
          accessibilityLabel={`每 100 g ${MACRO_LABELS[nutrientKey]}（g）`}
        />
      </Animated.View>
    </View>
  );
}

export function FoodScreen({ foods, onAdd, onUpdate, onDelete }: FoodScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [name, setName] = useState('');
  const [nutrients, setNutrients] = useState<Record<MacroKey, string>>(EMPTY_NUTRIENTS);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [nameFocused, setNameFocused] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const nameInputRef = useRef<TextInputInstance>(null);
  const proteinInputRef = useRef<TextInputInstance>(null);
  const carbsInputRef = useRef<TextInputInstance>(null);
  const fatInputRef = useRef<TextInputInstance>(null);
  const nutrientInputRefs: Record<MacroKey, RefObject<TextInputInstance | null>> = {
    protein: proteinInputRef,
    carbs: carbsInputRef,
    fat: fatInputRef,
  };
  const {
    scale: submitScale,
    onPressIn: handleSubmitPressIn,
    onPressOut: handleSubmitPressOut,
  } = usePressScaleValue(0.98, reduceMotion);

  const isEditing = editingId !== null;
  const nutrientFormatError =
    error !== '' && MACRO_KEYS.some((key) => parseFoodNutrientInput(nutrients[key]) === null);
  const nameBorder = useFocusBorder(
    colors,
    nameFocused,
    error !== '' && name.trim() === '',
    reduceMotion,
  );

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNutrients(EMPTY_NUTRIENTS);
    setError('');
  };

  const handleNameChange = (value: string) => {
    setName(value);
    if (error) setError('');
  };

  const handleNutrientChange = (key: MacroKey, value: string) => {
    setNutrients((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  const handleSubmit = () => {
    const result = validateFoodDraft({ name, ...nutrients }, foods, editingId);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (editingId !== null) {
      onUpdate(editingId, result.fields);
    } else {
      onAdd(result.fields);
    }
    resetForm();
    Keyboard.dismiss();
  };

  const handleNutrientSubmit = (key: MacroKey) => {
    if (key === 'protein') {
      carbsInputRef.current?.focus();
    } else if (key === 'carbs') {
      fatInputRef.current?.focus();
    } else {
      handleSubmit();
    }
  };

  const handleStartEdit = (food: FoodItem) => {
    const draft = foodToDraft(food);
    setEditingId(food.id);
    setName(draft.name);
    setNutrients({ protein: draft.protein, carbs: draft.carbs, fat: draft.fat });
    setError('');
    scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    requestAnimationFrame(() => nameInputRef.current?.focus());
  };

  const handleCancelEdit = () => {
    resetForm();
    Keyboard.dismiss();
  };

  const handleDelete = (food: FoodItem) => {
    onDelete(food.id);
    if (editingId === food.id) {
      resetForm();
      Keyboard.dismiss();
    }
  };

  return (
    <ScrollView
      ref={scrollRef}
      testID="food-screen"
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View testID="food-form-card" style={styles.card}>
        <Text testID="food-form-title" style={styles.title}>
          {isEditing ? '编辑食物' : '添加食物'}
        </Text>

        <View style={styles.field}>
          <Text style={styles.label}>食物名称</Text>
          <Animated.View style={[styles.inputFrame, { borderColor: nameBorder }]}>
            <TextInput
              ref={nameInputRef}
              testID="food-name-input"
              style={styles.nameInput}
              value={name}
              onChangeText={handleNameChange}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              onSubmitEditing={() => proteinInputRef.current?.focus()}
              placeholder="例如 鸡胸肉"
              placeholderTextColor={colors.textMuted}
              returnKeyType="next"
              maxLength={FOOD_NAME_MAX_LENGTH}
              accessibilityLabel="食物名称"
            />
          </Animated.View>
        </View>

        <View style={styles.basisHeader}>
          <Text style={styles.sectionLabel}>{FOOD_BASIS_LABEL} 营养含量</Text>
          <Text style={styles.sectionUnit}>g / 100 g</Text>
        </View>
        <View style={styles.nutrientRow}>
          {MACRO_KEYS.map((key) => (
            <NutrientField
              key={key}
              nutrientKey={key}
              value={nutrients[key]}
              invalid={nutrientFormatError && parseFoodNutrientInput(nutrients[key]) === null}
              reduceMotion={reduceMotion}
              styles={styles}
              colors={colors}
              inputRef={nutrientInputRefs[key]}
              onChangeText={(value) => handleNutrientChange(key, value)}
              onSubmitEditing={() => handleNutrientSubmit(key)}
            />
          ))}
        </View>

        {error ? (
          <Text testID="food-error" style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <View style={styles.actionsRow}>
          {isEditing ? (
            <Pressable
              testID="food-cancel-edit"
              accessibilityRole="button"
              onPress={handleCancelEdit}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.secondaryPressed]}
            >
              <Text style={styles.cancelText}>取消</Text>
            </Pressable>
          ) : null}
          <Pressable
            testID="food-submit"
            accessibilityRole="button"
            onPress={handleSubmit}
            onPressIn={handleSubmitPressIn}
            onPressOut={handleSubmitPressOut}
            style={[styles.submitPressable, isEditing && styles.submitPressableEditing]}
          >
            <Animated.View style={[styles.submitButton, { transform: [{ scale: submitScale }] }]}>
              <Text style={styles.submitText}>{isEditing ? '保存修改' : '添加食物'}</Text>
            </Animated.View>
          </Pressable>
        </View>
      </View>

      <View testID="food-list-card" style={styles.card}>
        <Text testID="food-list-title" style={styles.title}>
          我的食物
        </Text>
        {foods.length === 0 ? (
          <View testID="food-empty" style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>还没有添加食物</Text>
            <Text style={styles.emptyText}>填写上方名称和营养含量后点击添加</Text>
          </View>
        ) : (
          <View style={styles.foodList}>
            {foods.map((food, index) => (
              <View key={food.id}>
                {index > 0 ? <View style={styles.foodDivider} /> : null}
                <View testID={`food-row-${index}`} style={styles.foodRow}>
                  <View style={styles.foodHead}>
                    <Text testID={`food-name-${index}`} style={styles.foodName} numberOfLines={1}>
                      {food.name}
                    </Text>
                    <View style={styles.foodActions}>
                      <Pressable
                        testID={`food-edit-${index}`}
                        accessibilityRole="button"
                        accessibilityLabel={`编辑 ${food.name}`}
                        onPress={() => handleStartEdit(food)}
                        style={({ pressed }) => [
                          styles.foodAction,
                          pressed && styles.foodActionPressed,
                        ]}
                      >
                        <Text style={styles.editText}>编辑</Text>
                      </Pressable>
                      <Pressable
                        testID={`food-delete-${index}`}
                        accessibilityRole="button"
                        accessibilityLabel={`删除 ${food.name}`}
                        onPress={() => handleDelete(food)}
                        style={({ pressed }) => [
                          styles.foodAction,
                          pressed && styles.foodActionPressed,
                        ]}
                      >
                        <Text style={styles.deleteText}>删除</Text>
                      </Pressable>
                    </View>
                  </View>
                  <Text testID={`food-macros-${index}`} style={styles.foodMacros}>
                    <Text style={styles.foodBasis}>{FOOD_BASIS_LABEL} · </Text>
                    {formatFoodMacros(food)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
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
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      textAlign: 'center',
      color: colors.textPrimary,
    },
    field: {
      marginTop: 16,
    },
    label: {
      marginBottom: 8,
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    inputFrame: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      backgroundColor: colors.inputBackground,
    },
    nameInput: {
      flex: 1,
      height: '100%',
      borderRadius: 11,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
      paddingVertical: 0,
      fontSize: 17,
      fontWeight: '600',
      color: colors.textPrimary,
      outlineStyle: 'solid',
      outlineWidth: 0,
      outlineColor: 'transparent',
    },
    basisHeader: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    sectionLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    sectionUnit: {
      fontSize: 12,
      color: colors.textMuted,
    },
    nutrientRow: {
      marginTop: 8,
      flexDirection: 'row',
      gap: 8,
    },
    nutrientField: {
      flex: 1,
      minWidth: 0,
    },
    nutrientLabel: {
      marginBottom: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    nutrientInputFrame: {
      height: 48,
      borderRadius: 10,
      borderWidth: 1,
      backgroundColor: colors.inputBackground,
    },
    nutrientInput: {
      flex: 1,
      height: '100%',
      borderRadius: 9,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 4,
      paddingVertical: 0,
      fontSize: 17,
      fontWeight: '600',
      color: colors.textPrimary,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
      outlineStyle: 'solid',
      outlineWidth: 0,
      outlineColor: 'transparent',
    },
    error: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    actionsRow: {
      marginTop: 16,
      flexDirection: 'row',
      gap: 8,
    },
    submitPressable: {
      flex: 1,
    },
    submitPressableEditing: {
      flex: 2,
    },
    submitButton: {
      minHeight: 48,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    submitText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.accentText,
    },
    cancelButton: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryPressed: {
      backgroundColor: colors.headerSurface,
    },
    cancelText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    emptyBox: {
      marginTop: 16,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 18,
      alignItems: 'center',
      backgroundColor: colors.inputBackground,
    },
    emptyTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    emptyText: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
      textAlign: 'center',
    },
    foodList: {
      marginTop: 8,
    },
    foodDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    foodRow: {
      paddingTop: 6,
      paddingBottom: 10,
    },
    foodHead: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    foodName: {
      flex: 1,
      minWidth: 0,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    foodActions: {
      flexDirection: 'row',
      alignItems: 'center',
      marginRight: -8,
    },
    foodAction: {
      minWidth: 44,
      minHeight: 44,
      paddingHorizontal: 8,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    foodActionPressed: {
      backgroundColor: colors.headerSurface,
    },
    editText: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    deleteText: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.danger,
    },
    foodMacros: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    foodBasis: {
      color: colors.textMuted,
    },
  });
}
