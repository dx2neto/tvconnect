import {
  useHideSplashScreenCallback,
  useKeplerBackHandler,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {WebView} from '@amazon-devices/webview';
import * as React from 'react';
import {useCallback, useRef} from 'react';
import {StyleSheet, View} from 'react-native';

// O app vai dentro do pacote (assets/, montado por build-web.js); so canais e login vem da internet.
const APP = 'file:///pkg/assets/index.html';

export const App = () => {
  usePreventHideSplashScreen();
  const hideSplash = useHideSplashScreenCallback();
  const back = useKeplerBackHandler();
  const hidden = useRef(false);
  const ready = useCallback(() => {
    if (!hidden.current) {
      hidden.current = true;
      hideSplash();
    }
  }, [hideSplash]);

  return (
    <View style={styles.container}>
      <WebView
        style={styles.webview}
        source={{uri: APP}}
        javaScriptEnabled
        domStorageEnabled
        hasTVPreferredFocus
        allowSystemKeyEvents
        allowsDefaultMediaControl
        mediaPlaybackRequiresUserAction={false}
        onShouldStartLoadWithRequest={({url}) =>
          url.startsWith('file:///pkg/assets/')
        }
        onMessage={({nativeEvent}) => {
          if (nativeEvent.data === 'sair') {
            back.exitApp();
          }
        }}
        onLoad={ready}
        onError={({nativeEvent: {code, url, description}}) => {
          console.error(`[onError] ${code} ${url} ${description}`);
          ready();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000000'},
  webview: {flex: 1, backgroundColor: '#000000'},
});
