// App.js
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LoginScreen from './screens/LoginScreen';           // ✅ Path to LoginScreen.js
import HomeScreen from './screens/HomeScreen';             // ✅ Path to HomeScreen.js
import RecognizeAndSubmitViolation from './screens/RecognizeFaceScreen';





const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
  <Stack.Navigator initialRouteName="Login">
    <Stack.Screen name="Login" component={LoginScreen}  options={{headerShown:false}}/>
<Stack.Screen 
  name="Home" 
  component={HomeScreen} 
   options={{ headerShown: false }} 
/>
    <Stack.Screen name="AutoDetectScreen" component={RecognizeAndSubmitViolation} 
//  options={{ headerShown: false }} 
/>
  </Stack.Navigator>
</NavigationContainer>

  );
}
