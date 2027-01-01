// 底部栏目图标组件：以线稿绘制“主页”打卡本、“饮食”碗筷与“计算”身体秤图标；颜色由主题控制，不包含交互与文字。
import Svg, { G, Path, Rect } from 'react-native-svg';

type TabIconProps = {
  name: 'home' | 'diet' | 'calc';
  color: string;
  size?: number;
};

export function TabIcon({ name, color, size = 22 }: TabIconProps) {
  return (
    <Svg testID={`tab-icon-${name}`} width={size} height={size} viewBox="0 0 24 24" fill="none">
      <G stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        {name === 'home' ? (
          <>
            <Rect x={4} y={4.8} width={16} height={15.8} rx={3.4} />
            <Path d="M8.2 3.1v3.4 M15.8 3.1v3.4" />
            <Path d="M4.2 9h15.6" strokeOpacity={0.32} />
            <Path d="M8.4 14.3l2.4 2.4 4.8-4.9" />
          </>
        ) : name === 'diet' ? (
          <>
            <Rect x={4} y={4} width={16} height={16} rx={4.4} />
            <Path d="M7.6 12h8.8" />
            <Path d="M8.4 12a3.6 3.6 0 0 0 7.2 0" />
            <Path d="M13.6 6.8l-2.9 4.4M16 7.4l-2.9 4.2" />
          </>
        ) : (
          <>
            <Rect x={3.8} y={3.8} width={16.4} height={16.4} rx={4.6} />
            <Path d="M7.7 12.4a4.3 4.3 0 0 1 8.6 0" />
            <Path d="M12 12.4l2.1-2.8" />
            <Path d="M8.2 16.7h7.6" strokeOpacity={0.32} />
          </>
        )}
      </G>
    </Svg>
  );
}
