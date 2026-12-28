import {render} from '@testing-library/react-native';
import * as React from 'react';
import {App} from '../src/App';

const mockExit = jest.fn();
const mockHide = jest.fn();
jest.mock('@amazon-devices/webview', () => ({WebView: 'WebView'}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
  usePreventHideSplashScreen: jest.fn(),
  useHideSplashScreenCallback: () => mockHide,
  useKeplerBackHandler: () => ({exitApp: mockExit}),
  StyleSheet: {create: (styles: unknown) => styles},
  View: 'View',
}));

describe('App', () => {
  const props = () => (render(<App />).toJSON() as any).children[0].props;

  it('sai so quando o app pede', () => {
    const p = props();
    p.onMessage({nativeEvent: {data: 'outra coisa'}});
    expect(mockExit).not.toHaveBeenCalled();
    p.onMessage({nativeEvent: {data: 'sair'}});
    expect(mockExit).toHaveBeenCalledTimes(1);
  });

  it('esconde a abertura uma vez e nao abre outros sites', () => {
    const p = props();
    p.onLoad();
    p.onLoad();
    expect(mockHide).toHaveBeenCalledTimes(1);
    expect(p.onShouldStartLoadWithRequest({url: 'https://exemplo.com'})).toBe(false);
    expect(p.onShouldStartLoadWithRequest({url: 'file:///pkg/assets/index.html#/home'})).toBe(true);
  });
});
