// 底部栏目图标组件：以线稿绘制“主页”打卡本、“饮食”碗筷、“食物”苹果、“计算”身体秤与“我的”人像图标；颜色由主题控制，不包含交互与文字。
import Svg, { G, Path, Rect } from 'react-native-svg';

type TabIconProps = {
  name: 'home' | 'diet' | 'food' | 'calc' | 'mine';
  color: string;
  size?: number;
  testID?: string;
};

export function TabIcon({ name, color, size = 22, testID = `tab-icon-${name}` }: TabIconProps) {
  return (
    <Svg testID={testID} width={size} height={size} viewBox="0 0 24 24" fill="none">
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
        ) : name === 'food' ? (
          <>
            <Rect x={4} y={4} width={16} height={16} rx={4.4} />
            <Path d="M12 10.1c-.8-.7-1.9-.9-3-.5-1.3.4-2.1 1.7-1.9 3.3.2 2 1.5 3.6 3.1 4 .8.2 1.4 0 1.8-.5.4.5 1 .7 1.8.5 1.6-.4 2.9-2 3.1-4 .2-1.6-.6-2.9-1.9-3.3-1.1-.4-2.2-.2-3 .5Z" />
            <Path d="M12 10V8.1" />
            <Path d="M12.4 8.6c.4-1.2 1.4-1.9 2.9-1.9-.3 1.3-1.3 2-2.9 1.9Z" />
          </>
        ) : name === 'mine' ? (
          <>
            <Rect x={4} y={4} width={16} height={16} rx={4.4} />
            <Path d="M12 11.3a2.35 2.35 0 1 0 0-4.7 2.35 2.35 0 0 0 0 4.7Z" />
            <Path d="M7.9 17.4c.5-2.3 2.1-3.5 4.1-3.5s3.6 1.2 4.1 3.5" />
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
