// 栏目滑动协同模块：向栏目子页面暴露“正在拖动内部横向控件”的 UI 线程标记，让分页手势据此放弃接管；不包含页面位移与手势识别。
import { createContext, useCallback, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export const SwipeDragContext = createContext<SharedValue<boolean> | null>(null);

export function useSwipeDragFlag(): (active: boolean) => void {
  const flag = useContext(SwipeDragContext);
  return useCallback(
    (active: boolean) => {
      flag?.set(active);
    },
    [flag],
  );
}
