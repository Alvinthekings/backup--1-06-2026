import React, { useState, useEffect } from 'react';
import { 
  View, 
  TextInput, 
  TouchableOpacity, 
  Text, 
  StyleSheet, 
  Alert,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Easing
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { login } from '../api';
import { Ionicons } from '@expo/vector-icons';

const LoginScreen = ({ navigation }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [shakeAnimation] = useState(new Animated.Value(0));

  useEffect(() => {
    const loadSavedCredentials = async () => {
      try {
        const savedEmail = await AsyncStorage.getItem('savedEmail');
        const savedPassword = await AsyncStorage.getItem('savedPassword');
        if (savedEmail && savedPassword) {
          setEmail(savedEmail);
          setPassword(savedPassword);
          setRememberMe(true);
        }
      } catch (error) {
        console.error('Error loading saved credentials:', error);
      }
    };
    loadSavedCredentials();
  }, []);

  const validateEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      return 'Email is required';
    } else if (!emailRegex.test(email)) {
      return 'Please enter a valid email address';
    }
    return '';
  };

  const validatePassword = (password) => {
    if (!password) {
      return 'Password is required';
    } else if (password.length < 6) {
      return 'Password must be at least 6 characters';
    }
    return '';
  };

  const startShake = () => {
    Animated.sequence([
      Animated.timing(shakeAnimation, { toValue: 10, duration: 100, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: -10, duration: 100, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: 10, duration: 100, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnimation, { toValue: 0, duration: 100, easing: Easing.linear, useNativeDriver: true })
    ]).start();
  };

  const handleLogin = async () => {
    const emailValidationError = validateEmail(email);
    const passwordValidationError = validatePassword(password);
    
    setEmailError(emailValidationError);
    setPasswordError(passwordValidationError);
    
    //console.log("Login error:", error.response?.status, error.response?.data);
    if (emailValidationError || passwordValidationError) {
      startShake();
      return;
    }


    setIsLoading(true);
    
    try {
      const result = await login(email, password);

      if (result.error) {
        Alert.alert('Login Failed', result.message);
      } else {
        if (result.token) {
          await AsyncStorage.setItem('authToken', result.token);
          await AsyncStorage.setItem('userData', JSON.stringify(result.user));

          if (rememberMe) {
            await AsyncStorage.setItem('savedEmail', email);
            await AsyncStorage.setItem('savedPassword', password);
          } else {
            await AsyncStorage.removeItem('savedEmail');
            await AsyncStorage.removeItem('savedPassword');
          }
        }

        //Alert.alert('Login Success', `Welcome ${result.user.name}`);
        navigation.navigate('Home', { user: result.user });
      }
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const animatedStyle = {
    transform: [{ translateX: shakeAnimation }]
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.fullScreenCard}
    >
      <Animated.View style={[styles.fullScreenCardBox, animatedStyle]}>
        <View style={styles.shieldIconWrapper}>
          <Ionicons name="shield-checkmark" size={56} color="#2c683f" />
        </View>
        <Text style={styles.portalTitle}>Discipline Officer Login</Text>
        <Text style={styles.portalSubtitle}>Login to access the discipline management system</Text>

        <View style={styles.inputLabelWrapper}>
          <Ionicons name="mail-outline" size={18} color="#2c683f" style={styles.inputIcon} />
          <Text style={styles.inputLabel}>Email Address</Text>
        </View>
        <View style={styles.inputContainerNew}>
          <TextInput
            style={[styles.inputNew, emailError ? styles.inputError : null]}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (emailError) setEmailError(validateEmail(text));
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholderTextColor="#8a8a8a"
            onBlur={() => setEmailError(validateEmail(email))}
          />
          {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}
        </View>

        <View style={styles.inputLabelWrapper}>
          <Ionicons name="lock-closed-outline" size={18} color="#2c683f" style={styles.inputIcon} />
          <Text style={styles.inputLabel}>Password</Text>
        </View>
        <View style={styles.inputContainerNew}>
          <View style={[styles.passwordInputNew, passwordError ? styles.inputError : null]}>
            <TextInput
              style={styles.passwordTextInputNew}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (passwordError) setPasswordError(validatePassword(text));
              }}
              secureTextEntry={!showPassword}
              placeholderTextColor="#8a8a8a"
              onBlur={() => setPasswordError(validatePassword(password))}
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              style={styles.eyeButton}
            >
              <Ionicons
                name={showPassword ? 'eye-off' : 'eye'}
                size={22}
                color="#2c683f"
              />
            </TouchableOpacity>
          </View>
          {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}
        </View>

        <View style={styles.rememberMeRow}>
          <TouchableOpacity 
            style={styles.rememberMeContainer}
            onPress={() => setRememberMe(!rememberMe)}
          >
            <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
              {rememberMe && <Ionicons name="checkmark" size={16} color="#fff" />}
            </View>
            <Text style={styles.rememberMeText}>Remember Me</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity 
          style={[styles.loginButtonNew, isLoading && styles.loginButtonDisabled]} 
          onPress={handleLogin}
          disabled={isLoading}
        >
          <Ionicons name="log-in-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
          <Text style={styles.loginButtonTextNew}>Login to Portal</Text>
        </TouchableOpacity>
      </Animated.View>
    </KeyboardAvoidingView>
  );
};

export default LoginScreen;

const styles = StyleSheet.create({
  fullScreenCard: {
    flex: 1,
    backgroundColor: '#f8fcf6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenCardBox: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#fff',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2c683f',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 8,
  },
  fullScreenScroll: {
    flexGrow: 1,
    minHeight: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fcf6',
    paddingVertical: 32,
  },
  fullScreenWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    minHeight: '100%',
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  container: {
    flex: 1,
    backgroundColor: '#f8fcf6',
  },
  centeredCardWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  centeredCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 18,
    alignItems: 'center',
    shadowColor: '#2c683f',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 8,
  },
  shieldIconWrapper: {
    marginBottom: 12,
    alignItems: 'center',
  },
  portalTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#2c683f',
    textAlign: 'center',
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  portalSubtitle: {
    fontSize: 15,
    color: '#5A8F69',
    textAlign: 'center',
    marginBottom: 22,
    letterSpacing: 0.1,
  },
  inputLabelWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 2,
    marginTop: 10,
  },
  inputIcon: {
    marginRight: 6,
  },
  inputLabel: {
    fontSize: 15,
    color: '#2c683f',
    fontWeight: '500',
  },
  inputContainerNew: {
    width: '100%',
    marginBottom: 10,
  },
  inputNew: {
    height: 48,
    borderColor: '#cde3c6',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    backgroundColor: '#f6fefb',
    fontSize: 16,
    color: '#333',
  },
  passwordInputNew: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderColor: '#cde3c6',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    backgroundColor: '#f6fefb',
  },
  passwordTextInputNew: {
    flex: 1,
    fontSize: 16,
    color: '#333',
  },
  eyeButton: {
    padding: 4,
  },
  inputError: {
    borderColor: '#ff6b6b',
  },
  errorText: {
    color: '#ff6b6b',
    fontSize: 13,
    marginTop: 2,
    marginLeft: 2,
  },
  rememberMeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 18,
    marginTop: 2,
  },
  rememberMeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderColor: '#2c683f',
    borderRadius: 4,
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  checkboxChecked: {
    backgroundColor: '#2c683f',
  },
  rememberMeText: {
    color: '#2c683f',
    fontSize: 14,
    fontWeight: '500',
  },
  loginButtonNew: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2c683f',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
    width: '100%',
    marginTop: 10,
    marginBottom: 6,
    shadowColor: '#2c683f',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
    justifyContent: 'center',
  },
  loginButtonDisabled: {
    opacity: 0.7,
  },
  loginButtonTextNew: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
});
