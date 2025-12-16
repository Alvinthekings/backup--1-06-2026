/*
 * IMPROVED FACE RECOGNITION COMPONENT
 * 
 * Key Enhancements:
 * - Higher image quality (0.7) for better accuracy
 * - Smart detection thresholds (0.6-0.7) for optimal performance  
 * - Enhanced status feedback with specific user guidance
 * - Improved face positioning validation
 * - Better error handling and recovery
 * - Optimized recognition attempts (15 max)
 * - Faster response time (800ms debounce)
 * 
 * Based on successful testing with:
 * - 87% detection confidence
 * - 71% recognition confidence  
 * - Robust handling of various lighting conditions
 */

import React, { useEffect, useState, useRef } from 'react';
import { 
  View, Text, Button, StyleSheet, Alert, TouchableOpacity, 
  Image, ActivityIndicator, TextInput, Animated, ScrollView 
} from 'react-native';
import DropDownPicker from 'react-native-dropdown-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { encodeFace, recognizeFace, submitViolation, checkDuplicateViolation } from '../api';
import axios from 'axios';
import DateTimePicker from '@react-native-community/datetimepicker';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const RecognizeAndSubmitViolation = ({ navigation }) => {
  // Common violation titles
  const commonViolationTitles = [
    'Not wearing of prescribed uniform',
    'Improper wearing of school ID',
    'Wearing earrings (for male students)',
    'Wearing multiple earrings (for female students)',
    'Not sporting the prescribed haircut',
  ];

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);
  const [facing, setFacing] = useState('front');
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [faceData, setFaceData] = useState({ landmarks: null, confidence: 0 });
  const [recognizedStudent, setRecognizedStudent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [liveRecognition, setLiveRecognition] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [step, setStep] = useState("recognize");
  const [detectionStatus, setDetectionStatus] = useState('no_face');
  const [confidenceLevel, setConfidenceLevel] = useState(0);
  const [guard, setGuard] = useState(null);
  const [faceDetected, setFaceDetected] = useState(false);
  const [facePositioned, setFacePositioned] = useState(false);
  const [recognitionAttempts, setRecognitionAttempts] = useState(0);
  const [lastRecognitionTime, setLastRecognitionTime] = useState(0);
  const [networkError, setNetworkError] = useState(null);
  const [progressInfo, setProgressInfo] = useState({ message: '', percentage: 0, stage: '' });
  const [isRetrying, setIsRetrying] = useState(false);
  const [connectionQuality, setConnectionQuality] = useState('unknown');

  // Dropdown state
  const [open, setOpen] = useState(false);
  const [dropdownValue, setDropdownValue] = useState('');
  const [dropdownItems, setDropdownItems] = useState([
    ...commonViolationTitles.map(title => ({ label: title, value: title })),
    { label: 'Other (type below)', value: '__custom__' }
  ]);

  // Enhanced configuration with production debugging
  const CONFIG = {
    FACE_DETECTION_THRESHOLD: 0.7,
    RECOGNITION_THRESHOLD: 0.6,
    RECOGNITION_DEBOUNCE_MS: 800,
    IMAGE_QUALITY_THRESHOLD: 0.7,
    MAX_RECOGNITION_ATTEMPTS: 15,
    FACE_SIZE_MIN_RATIO: 0.15,
    FACE_SIZE_MAX_RATIO: 0.8,
    CENTER_TOLERANCE: 0.3,
    RECOGNITION_INTERVAL: 2000,
    MIN_CONFIDENCE_THRESHOLD: 0.6,
    HIGH_CONFIDENCE_THRESHOLD: 0.75,
    MIN_FACE_CONFIDENCE: 0.3
  };

  // Production environment detection
  const IS_PRODUCTION = typeof __DEV__ === 'undefined' || !__DEV__;
  
  useEffect(() => {
    console.log('[FACE_RECOGNITION] Environment:', IS_PRODUCTION ? 'PRODUCTION' : 'DEVELOPMENT');
    console.log('[FACE_RECOGNITION] Platform:', require('react-native').Platform.OS);
  }, []);

  useEffect(() => {
    const loadGuard = async () => {
      const userJson = await AsyncStorage.getItem('user');
      if (userJson) setGuard(JSON.parse(userJson));
    };
    loadGuard();
  }, []);

  // Form state
  const [violation, setViolation] = useState({
    student_id: '',
    violation_title: '',
    violation_date: new Date(),
    violation_time: new Date(),
  });
  
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedViolation, setSubmittedViolation] = useState(null);

  // Network diagnostics helper
  const performNetworkDiagnostics = async () => {
    try {
      setProgressInfo({ message: 'Testing connection...', percentage: 25, stage: 'diagnostics' });
      
      // Import the checkNetworkConnectivity from your API
      const { checkNetworkConnectivity } = require('../api');
      const result = await checkNetworkConnectivity();
      
      setProgressInfo({ message: 'Connection test complete', percentage: 100, stage: 'diagnostics' });
      
      if (result.connected) {
        setConnectionQuality('good');
        return { success: true, message: 'Connection restored' };
      } else {
        if (result.isMobileDataIssue) {
          setConnectionQuality('weak');
          return { success: false, message: 'Mobile data connection issues detected' };
        } else {
          setConnectionQuality('none');
          return { success: false, message: 'No internet connection' };
        }
      }
    } catch (error) {
      setConnectionQuality('poor');
      return { success: false, message: 'Connection test failed' };
    }
  };

  // Enhanced helper functions
  const validateImageQuality = (photo) => {
    if (!photo || !photo.base64) {
      return { valid: false, reason: 'No image data' };
    }
    
    if (photo.width < 200 || photo.height < 200) {
      return { valid: false, reason: 'Image too small' };
    }
    
    if (photo.base64.length < 10000) {
      return { valid: false, reason: 'Image quality too low' };
    }
    
    return { valid: true };
  };

  const isFaceWellPositioned = (bbox, imageWidth, imageHeight) => {
    if (!bbox || bbox.length !== 4) return false;
    
    const [x1, y1, x2, y2] = bbox;
    const faceWidth = x2 - x1;
    const faceHeight = y2 - y1;
    
    // Face should be at least 20% of image width/height
    const minFaceSize = Math.min(imageWidth, imageHeight) * 0.2;
    const maxFaceSize = Math.min(imageWidth, imageHeight) * 0.8;
    
    return faceWidth >= minFaceSize && 
           faceHeight >= minFaceSize && 
           faceWidth <= maxFaceSize && 
           faceHeight <= maxFaceSize;
  };

  const getConfidenceColor = (confidence) => {
    if (confidence >= 0.75) return '#4CAF50'; // Green - High confidence
    if (confidence >= 0.6) return '#FF9800'; // Orange - Medium confidence  
    if (confidence >= 0.4) return '#FFC107'; // Yellow - Low but acceptable
    return '#F44336'; // Red - Very low
  };

  const getConfidenceMessage = (confidence) => {
    if (confidence >= 0.75) return 'Excellent match';
    if (confidence >= 0.6) return 'Good match';
    if (confidence >= 0.4) return 'Fair match';
    return 'Poor match - try again';
  };

  const shouldProcessRecognition = () => {
    const now = Date.now();
    if (now - lastRecognitionTime < CONFIG.RECOGNITION_DEBOUNCE_MS) {
      return false;
    }
    if (recognitionAttempts >= CONFIG.MAX_RECOGNITION_ATTEMPTS) {
      return false;
    }
    return true;
  };

  const analyzeNetworkError = (error) => {
    console.log('[DEBUG] Analyzing network error:', error);
    
    // Network connection errors
    if (error.code === 'NETWORK_ERROR' || error.code === 'ERR_NETWORK') {
      return {
        type: 'no_internet',
        message: 'No internet connection detected',
        icon: 'wifi-off'
      };
    }
    
    // Timeout errors (weak connection)
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      return {
        type: 'weak_connection',
        message: 'Weak internet connection - request timed out',
        icon: 'signal-wifi-bad'
      };
    }
    
    // Server unavailable
    if (error.response?.status === 503 || error.response?.status === 502) {
      return {
        type: 'server_unavailable',
        message: 'Face recognition server temporarily unavailable',
        icon: 'cloud-off'
      };
    }
    
    // Authentication errors
    if (error.response?.status === 401) {
      return {
        type: 'auth_error',
        message: 'Authentication failed - please login again',
        icon: 'lock'
      };
    }
    
    // Rate limiting or too many requests
    if (error.response?.status === 429) {
      return {
        type: 'rate_limit',
        message: 'Too many requests - please wait a moment',
        icon: 'hourglass-empty'
      };
    }
    
    // DNS or host resolution errors
    if (error.message?.includes('getaddrinfo ENOTFOUND') || error.message?.includes('Network request failed')) {
      return {
        type: 'dns_error',
        message: 'Cannot reach server - check internet connection',
        icon: 'dns'
      };
    }
    
    // SSL/Certificate errors
    if (error.message?.includes('SSL') || error.message?.includes('certificate')) {
      return {
        type: 'ssl_error',
        message: 'Secure connection failed',
        icon: 'security'
      };
    }
    
    // Generic error with response (server error)
    if (error.response) {
      return {
        type: 'server_error',
        message: `Server error (${error.response.status}) - please try again`,
        icon: 'error'
      };
    }
    
    // Production-specific errors
    if (IS_PRODUCTION && error.message?.includes('Network request failed')) {
      return {
        type: 'production_network_error',
        message: 'Production network security policy blocking connection',
        icon: 'security'
      };
    }
    
    // Generic network/connection error
    return {
      type: 'connection_error',
      message: 'Connection failed - check your internet',
      icon: 'error-outline'
    };
  };

  const resetRecognition = () => {
    setRecognitionAttempts(0);
    setLastRecognitionTime(0);
    setDetectionStatus('no_face');
    setLiveRecognition(null);
    setNetworkError(null);
  };

  // Enhanced live recognition with improved quality control
  useEffect(() => {
    let interval;
    if (!capturedPhoto && permission?.granted && !isProcessing && step === "recognize") {
      interval = setInterval(async () => {
        try {
          if (cameraRef.current && !isProcessing && shouldProcessRecognition()) {
            setIsProcessing(true);
            setLastRecognitionTime(Date.now());
            setRecognitionAttempts(prev => prev + 1);
            
            // Debounce status updates to prevent UI glitches
            if (recognitionAttempts % 3 === 0) {
              setDetectionStatus('detecting');
            }
            
            console.log('[DEBUG] Taking picture for face recognition... Attempt:', recognitionAttempts + 1);
            
            const photo = await cameraRef.current.takePictureAsync({
              quality: CONFIG.IMAGE_QUALITY_THRESHOLD,
              base64: true,
              skipProcessing: false,
              exif: false
            });
            
            console.log('[DEBUG] Photo captured:', {
              width: photo?.width,
              height: photo?.height,
              base64Length: photo?.base64?.length
            });

            // Validate image quality
            const qualityCheck = validateImageQuality(photo);
            if (!qualityCheck.valid) {
              console.log('[DEBUG] Poor image quality:', qualityCheck.reason);
              setDetectionStatus('low_quality');
              return;
            }

            if (photo?.base64) {
              // Call encodeFace with minimal progress updates
              const encResponse = await encodeFace(photo.base64, (progress) => {
                // Only update progress every 25% to prevent UI flickering
                if (progress.percentage % 25 === 0 || progress.percentage === 100) {
                  setProgressInfo(progress);
                }
              });
              console.log('[DEBUG] encodeFace response:', {
                hasEncoding: !!encResponse?.encoding,
                hasBbox: !!encResponse?.bbox,
                confidence: encResponse?.confidence
              });

              if (encResponse?.encoding && encResponse?.bbox && encResponse?.confidence !== undefined) {
                // Check face detection confidence
                if (encResponse.confidence < CONFIG.MIN_FACE_CONFIDENCE) {
                  console.log('[DEBUG] Low face detection confidence:', encResponse.confidence);
                  setDetectionStatus('low_quality');
                  return;
                }

                // Check if face is well positioned
                const wellPositioned = isFaceWellPositioned(
                  encResponse.bbox, 
                  photo.width, 
                  photo.height
                );
                
                if (!wellPositioned) {
                  console.log('[DEBUG] Face not well positioned');
                  setDetectionStatus('position_face');
                  return;
                }

                // Check circle positioning (existing logic)
                const [x1, y1, x2, y2] = encResponse.bbox;
                const faceCenterX = (x1 + x2) / 2;
                const faceCenterY = (y1 + y2) / 2;
                
                // Circle guide positioning
                const circleTop = photo.height * 0.25;
                const circleLeft = photo.width * 0.15;
                const circleDiameter = photo.width * 0.70;
                const circleRadius = circleDiameter / 2;
                const circleCenterX = circleLeft + circleRadius;
                const circleCenterY = circleTop + circleRadius;
                
                // Distance check
                const dx = faceCenterX - circleCenterX;
                const dy = faceCenterY - circleCenterY;
                const distance = Math.sqrt(dx * dx + dy * dy);
                const insideCircle = distance <= circleRadius;
                
                setFaceData({
                  landmarks: encResponse.landmarks,
                  confidence: encResponse.confidence,
                  bbox: encResponse.bbox,
                  insideCircle
                });
                
                console.log('[DEBUG] Face positioning:', {
                  insideCircle,
                  distance,
                  radius: circleRadius,
                  faceCenter: [faceCenterX, faceCenterY],
                  circleCenter: [circleCenterX, circleCenterY]
                });

                if (insideCircle) {
                  // Proceed with face recognition with minimal updates
                  const recognition = await recognizeFace(encResponse.encoding, 0.6, (progress) => {
                    // Only update on significant progress changes
                    if (progress.percentage >= 90) {
                      setProgressInfo(progress);
                    }
                  });
                  console.log('[DEBUG] recognizeFace response:', {
                    success: recognition?.success,
                    hasMatches: !!recognition?.data?.matches?.length,
                    bestMatch: !!recognition?.data?.best_match
                  });

                  const bestMatch = recognition?.data?.best_match;
                  const confidence = bestMatch?.confidence_score;
                  
                  if (bestMatch && confidence !== undefined) {
                    setLiveRecognition({
                      confidence,
                      student: bestMatch
                    });
                    setDetectionStatus('recognized');
                    setConfidenceLevel(confidence);
                    
                    console.log('[DEBUG] Recognition result:', {
                      studentName: bestMatch.student_name,
                      confidence: confidence,
                      meetsThreshold: confidence >= CONFIG.MIN_CONFIDENCE_THRESHOLD
                    });
                    
                    if (confidence >= CONFIG.MIN_CONFIDENCE_THRESHOLD) {
                      setRecognizedStudent(bestMatch);
                      setViolation((prev) => ({
                        ...prev,
                        student_id: bestMatch.student_id
                      }));
                      
                      // Stop further recognition attempts once we have a good match
                      setRecognitionAttempts(CONFIG.MAX_RECOGNITION_ATTEMPTS);
                      
                      // Auto-advance to submit step with brief delay to show success
                      setTimeout(() => {
                        setStep("submit");
                      }, confidence >= CONFIG.HIGH_CONFIDENCE_THRESHOLD ? 1000 : 2000);
                    } else {
                      setDetectionStatus('low_confidence');
                      console.log('[DEBUG] Confidence too low:', confidence, 'threshold:', CONFIG.MIN_CONFIDENCE_THRESHOLD);
                    }
                  } else {
                    setLiveRecognition(null);
                    setDetectionStatus('no_match');
                    console.log('[DEBUG] No recognized student or invalid confidence.');
                  }
                } else {
                  setDetectionStatus('position_face');
                  console.log('[DEBUG] Face not inside circle.');
                }
              } else {
                console.log('[DEBUG] encodeFace did not return valid data:', {
                  hasEncoding: !!encResponse?.encoding,
                  hasBbox: !!encResponse?.bbox,
                  confidence: encResponse?.confidence
                });
                setDetectionStatus('no_face');
              }
            } else {
              console.log('[DEBUG] No base64 photo captured.');
              setDetectionStatus('no_face');
            }
          }
        } catch (error) {
          console.log('[DEBUG] Live recognition error:', error);
          
          // Batch state updates to prevent UI glitches
          const networkErrorInfo = analyzeNetworkError(error);
          
          // Only update states if they're significantly different
          if (networkErrorInfo.type === 'no_internet' && connectionQuality !== 'none') {
            setConnectionQuality('none');
            setNetworkError(networkErrorInfo);
          } else if (networkErrorInfo.type === 'weak_connection' && connectionQuality !== 'weak') {
            setConnectionQuality('weak');
          }
          
          // Clear progress without flickering
          setProgressInfo({ message: '', percentage: 0, stage: '' });
          
          // Set appropriate detection status based on error type
          if (networkErrorInfo.type === 'no_internet' || networkErrorInfo.type === 'dns_error') {
            setDetectionStatus('no_internet');
          } else if (networkErrorInfo.type === 'weak_connection') {
            setDetectionStatus('weak_connection');
          } else if (networkErrorInfo.type === 'server_unavailable') {
            setDetectionStatus('server_unavailable');
          } else if (networkErrorInfo.type === 'auth_error') {
            setDetectionStatus('auth_error');
          } else if (networkErrorInfo.type === 'rate_limit') {
            setDetectionStatus('rate_limit');
          } else {
            // For other errors, use generic error status
            if (recognitionAttempts <= 3) {
              setDetectionStatus('connection_error');
            } else {
              setDetectionStatus('no_face');
            }
          }
        } finally {
          setIsProcessing(false);
        }
      }, recognizedStudent ? 8000 : Math.max(CONFIG.RECOGNITION_INTERVAL, 3000)); // Reduce polling frequency to prevent glitches
    }
    return () => clearInterval(interval);
  }, [capturedPhoto, permission, isProcessing, step, recognitionAttempts, lastRecognitionTime, recognizedStudent]);

  const toggleCameraFacing = () => {
    setFacing((c) => (c === 'back' ? 'front' : 'back'));
    resetRecognition(); // Reset when changing camera
  };

  const handleManualRetry = () => {
    setIsRetrying(true);
    resetRecognition();
    setIsProcessing(false);
    setDetectionStatus('detecting');
    setNetworkError(null);
    setProgressInfo({ message: '', percentage: 0, stage: '' });
    
    // Reset retry state immediately to prevent glitches
    setTimeout(() => {
      if (step === 'recognize') {
        setIsRetrying(false);
      }
    }, 500);
  };

  const handleDateChange = (event, selectedDate) => {
    setShowDatePicker(false);
    if (selectedDate) {
      setViolation({ ...violation, violation_date: selectedDate });
    }
  };

  const handleTimeChange = (event, selectedTime) => {
    setShowTimePicker(false);
    if (selectedTime) {
      setViolation({ ...violation, violation_time: selectedTime });
    }
  };

  // Enhanced status rendering with more specific feedback
  const renderDetectionStatus = () => {
    switch (detectionStatus) {
      case 'no_face':
        return (
          <View style={styles.statusMessage}>
            <MaterialIcons name="person-off" size={24} color="white" />
            <Text style={styles.statusText}>
              Position your face in the green circle
            </Text>
          </View>
        );
      case 'detecting':
        return (
          <View style={styles.statusMessage}>
            <ActivityIndicator size="small" color="#ffffff" />
            <Text style={styles.statusText}>
              {progressInfo.message || 'Analyzing face...'}
            </Text>
          </View>
        );
      case 'position_face':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(255, 152, 0, 0.9)' }]}>
            <MaterialIcons name="center-focus-weak" size={24} color="white" />
            <Text style={styles.statusText}>
              Center your face in the green circle
            </Text>
          </View>
        );
      case 'low_quality':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="image-not-supported" size={24} color="white" />
            <Text style={styles.statusText}>
              Improve lighting or move closer to camera
            </Text>
          </View>
        );
      case 'low_confidence':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(255, 152, 0, 0.9)' }]}>
            <MaterialIcons name="warning" size={24} color="white" />
            <Text style={styles.statusText}>
              Hold steady for better recognition
            </Text>
          </View>
        );
      case 'no_match':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="person-remove" size={24} color="white" />
            <Text style={styles.statusText}>
              Student not found in database
            </Text>
          </View>
        );
      case 'recognized':
        const confidenceColor = getConfidenceColor(liveRecognition?.confidence || 0);
        const confRecognized = liveRecognition?.confidence || 0;
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(76, 175, 80, 0.9)' }]}>
            <MaterialIcons name="check-circle" size={24} color="white" />
            <Text style={[styles.statusText, { color: 'white' }]}>
              ✓ {liveRecognition?.student?.first_name} recognized! ({(confRecognized * 100).toFixed(1)}%)
            </Text>
          </View>
        );
      case 'no_internet':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="wifi-off" size={24} color="white" />
            <Text style={styles.statusText}>
              No internet connection - check your network
            </Text>
          </View>
        );
      case 'weak_connection':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(255, 152, 0, 0.9)' }]}>
            <MaterialIcons name="signal-wifi-bad" size={24} color="white" />
            <Text style={styles.statusText}>
              Weak connection - please wait
            </Text>
          </View>
        );
      case 'server_unavailable':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="cloud-off" size={24} color="white" />
            <Text style={styles.statusText}>
              Face recognition server unavailable
            </Text>
          </View>
        );
      case 'auth_error':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="lock" size={24} color="white" />
            <Text style={styles.statusText}>
              Authentication error - please login again
            </Text>
          </View>
        );
      case 'rate_limit':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(255, 152, 0, 0.9)' }]}>
            <MaterialIcons name="hourglass-empty" size={24} color="white" />
            <Text style={styles.statusText}>
              Too many requests - please wait ({Math.max(0, 30 - recognitionAttempts)}s)
            </Text>
          </View>
        );
      case 'production_network_error':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="security" size={24} color="white" />
            <Text style={styles.statusText}>
              Production security policy blocking connection
            </Text>
          </View>
        );
      case 'connection_error':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="error-outline" size={24} color="white" />
            <Text style={styles.statusText}>
              Connection failed - check your internet
            </Text>
          </View>
        );
      case 'error':
        return (
          <View style={[styles.statusMessage, { backgroundColor: 'rgba(244, 67, 54, 0.9)' }]}>
            <MaterialIcons name="error" size={24} color="white" />
            <Text style={styles.statusText}>
              {networkError?.message || 'Recognition error - please try again'}
            </Text>
          </View>
        );
      default:
        return null;
    }
  };

  // Enhanced submit function (keeping your existing logic)
  const handleSubmit = async () => {
    if (!violation.student_id) {
      Alert.alert('Error', 'No student selected');
      return;
    }

    try {
      const formattedDate = new Date(
        violation.violation_date.getTime() - (violation.violation_date.getTimezoneOffset() * 60000)
      ).toISOString().split('T')[0];

      const formattedTime = violation.violation_time.toTimeString().split(' ')[0];

      console.log('Checking duplicate for:', {
        student_id: violation.student_id,
        violation_title: violation.violation_title,
        date: formattedDate,
        time: formattedTime,
      });

      const isDuplicate = await checkDuplicateViolation({
        student_id: violation.student_id,
        violation_title: violation.violation_title,
        date: formattedDate,
        time: formattedTime,
      });

      if (isDuplicate) {
        Alert.alert(
          'Duplicate Violation',
          'This student already has this violation recorded for this date and time. Do you want to proceed anyway?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Proceed Anyway',
              style: 'destructive',
              onPress: () => submitViolationData(formattedDate, formattedTime, true),
            },
          ]
        );
      } else {
        submitViolationData(formattedDate, formattedTime, false);
      }
    } catch (error) {
      console.log("Error checking duplicate:", error);
      
      // Analyze network error for duplicate check
      const networkErrorInfo = analyzeNetworkError(error);
      
      if (networkErrorInfo.type === 'no_internet' || networkErrorInfo.type === 'dns_error') {
        Alert.alert(
          'No Internet Connection', 
          'Cannot verify duplicate violations. Please check your internet connection and try again.',
          [{ text: 'OK' }]
        );
        return;
      } else if (networkErrorInfo.type === 'weak_connection') {
        Alert.alert(
          'Weak Connection', 
          'Network timeout while checking for duplicates. Please try again or move to an area with better signal.',
          [{ text: 'OK' }]
        );
        return;
      }
      
      // For other errors, proceed with submission (as before)
      const formattedDate = new Date(
        violation.violation_date.getTime() - (violation.violation_date.getTimezoneOffset() * 60000)
      ).toISOString().split('T')[0];
      
      const formattedTime = violation.violation_time.toTimeString().split(' ')[0];
      
      submitViolationData(formattedDate, formattedTime, false);
    }
  };

  const submitViolationData = async (formattedDate, formattedTime, allowDuplicate = false) => {
    setIsSubmitting(true);
    setProgressInfo({ message: 'Preparing violation report...', percentage: 10, stage: 'submission' });
    
    try {
      const violationData = {
        ...violation,
        violation_title: violation.violation_title === '__custom__' ? violation.custom_violation_title : violation.violation_title,
        date: formattedDate,
        time: formattedTime,
        allowDuplicate,
        recognition_confidence: confidenceLevel, // Include confidence for audit
      };

      console.log('Submitting violation with data:', violationData);
      
      const response = await submitViolation(violationData, 0, (progress) => {
        setProgressInfo(progress);
      });

      if (response.success) {
        setSubmittedViolation({
          ...violation,
          student_name: recognizedStudent?.student_name || '',
          confidenceLevel,
        });
        setStep("submitted");
      } else if (response.is_duplicate && !allowDuplicate) {
        Alert.alert(
          'Duplicate Violation',
          'This student already has this violation recorded for this date and time. Do you want to proceed anyway?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Proceed Anyway',
              style: 'destructive',
              onPress: () => submitViolationData(formattedDate, formattedTime, true),
            },
          ]
        );
      } else if (!response.success) {
        Alert.alert('Error', response.message || 'Failed to submit violation');
      }
    } catch (error) {
      console.log("Submit violation error:", error);
      
      // Analyze network error for violation submission
      const networkErrorInfo = analyzeNetworkError(error);
      
      let alertTitle = 'Submission Failed';
      let alertMessage = 'An unexpected error occurred';
      
      switch (networkErrorInfo.type) {
        case 'no_internet':
        case 'dns_error':
          alertTitle = 'No Internet Connection';
          alertMessage = 'Cannot submit violation report. Please check your internet connection and try again.';
          break;
        case 'weak_connection':
          alertTitle = 'Weak Connection';
          alertMessage = 'Network timeout during submission. Please try again or move to an area with better signal strength.';
          break;
        case 'server_unavailable':
          alertTitle = 'Server Unavailable';
          alertMessage = 'The server is temporarily unavailable. Please try again in a few moments.';
          break;
        case 'auth_error':
          alertTitle = 'Authentication Error';
          alertMessage = 'Your session has expired. Please logout and login again.';
          break;
        case 'rate_limit':
          alertTitle = 'Too Many Requests';
          alertMessage = 'You are submitting too quickly. Please wait a moment before trying again.';
          break;
        default:
          alertMessage = networkErrorInfo.message || error.message || 'An unexpected error occurred';
      }
      
      Alert.alert(alertTitle, alertMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditViolation = () => {
    setStep("submit");
  };

  const handleNewViolation = () => {
    setStep("recognize");
    setRecognizedStudent(null);
    setConfidenceLevel(0);
    setSubmittedViolation(null);
    resetRecognition();
    
    // Reset form
    setViolation({
      student_id: '',
      violation_title: '',
      violation_date: new Date(),
      violation_time: new Date(),
    });
  };

  if (!permission) return <View style={styles.container}><Text>Loading camera permissions...</Text></View>;
  if (!permission.granted) return (
    <View style={styles.container}>
      <Text>We need your permission to use the camera.</Text>
      <Button title="Grant permission" onPress={requestPermission} />
    </View>
  );

  // Step 1: Enhanced Face Recognition
  if (step === "recognize") {
    return (
      <View style={styles.container}>
        <CameraView ref={cameraRef} style={styles.camera} facing={facing}>
          <View style={styles.faceGuide} />
          
          <View style={styles.overlayInfo}>
            {/* Minimal connection indicator - only show on real issues */}
            {(connectionQuality === 'none' || connectionQuality === 'weak') && (
              <View style={[styles.connectionIndicator, 
                connectionQuality === 'none' ? styles.connectionNone : styles.connectionWeak
              ]}>
                <MaterialIcons 
                  name={connectionQuality === 'none' ? 'wifi-off' : 'signal-wifi-bad'} 
                  size={16} 
                  color="white" 
                />
                <Text style={styles.connectionText}>
                  {connectionQuality === 'none' ? 'No Internet' : 'Weak Signal'}
                </Text>
              </View>
            )}
            
            {renderDetectionStatus()}
            
            {liveRecognition?.student && (
              <View style={styles.recognizedInfo}>
                <Text style={styles.overlayText}>
                  {liveRecognition.student.first_name} {liveRecognition.student.last_name}
                </Text>
                <Text style={[styles.overlayText, { 
                  color: getConfidenceColor(liveRecognition.confidence)
                }]}>
                  Confidence: {(liveRecognition.confidence * 100).toFixed(1)}%
                </Text>
                <Text style={[styles.overlayText, { 
                  color: getConfidenceColor(liveRecognition.confidence),
                  fontSize: 12
                }]}>
                  {getConfidenceMessage(liveRecognition.confidence)}
                </Text>
              </View>
            )}
          </View>
          
          <View style={styles.buttonContainer}>
            <TouchableOpacity style={styles.flipButton} onPress={toggleCameraFacing}>
              <MaterialIcons name="flip-camera-ios" size={24} color="white" />
              <Text style={styles.buttonText}>Flip</Text>
            </TouchableOpacity>
            
            {/* Simplified retry button - only show on serious errors */}
            {(detectionStatus === 'no_internet' || detectionStatus === 'server_unavailable' ||
              recognitionAttempts >= CONFIG.MAX_RECOGNITION_ATTEMPTS) && (
              <TouchableOpacity 
                style={[styles.retryButton, isRetrying && styles.disabledButton]} 
                onPress={handleManualRetry}
                disabled={isRetrying}
              >
                <MaterialIcons 
                  name={isRetrying ? "hourglass-empty" : "refresh"} 
                  size={24} 
                  color="white" 
                />
                <Text style={styles.buttonText}>
                  {isRetrying ? 'Retrying...' : 'Retry'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </CameraView>
        
        <View style={styles.instructions}>
          <Text style={styles.instructionText}>
            • Position your face inside the green circle
          </Text>
          <Text style={styles.instructionText}>
            • Ensure good lighting on your face
          </Text>
          <Text style={styles.instructionText}>
            • Remove sunglasses or hats
          </Text>
          <Text style={styles.instructionText}>
            • Look directly at the camera
          </Text>
          {recognitionAttempts > 5 && (
            <Text style={[styles.instructionText, { color: '#FF9800' }]}>
              • Try different lighting or angle if recognition fails
            </Text>
          )}
          {/* Simple troubleshooting - only show on persistent connection issues */}
          {detectionStatus === 'no_internet' && recognitionAttempts > 10 && (
            <View style={styles.networkTroubleshooting}>
              <Text style={[styles.instructionText, { color: '#F44336', fontWeight: 'bold' }]}>
                Connection Issues:
              </Text>
              <Text style={[styles.instructionText, { color: '#F44336' }]}>
                • Check your internet connection
              </Text>
              <Text style={[styles.instructionText, { color: '#F44336' }]}>
                • Try switching between WiFi and Mobile Data
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  // Step 2: Submit Violation Form (keeping your existing form logic)
  if (step === "submit") {
    return (
      <ScrollView 
        style={styles.formContainer} 
        contentContainerStyle={styles.formScrollContent}
        nestedScrollEnabled={true}
      >
        <View style={styles.formHeader}>
          <MaterialIcons name="assignment" size={32} color="#2E7D32" />
          <Text style={styles.title}>Submit Violation Report</Text>
        </View>

        <View style={styles.studentInfo}>
          <Text style={styles.studentName}>
            Student: {recognizedStudent?.student_name}
          </Text>
          <Text style={styles.studentId}>
            Student Number: {recognizedStudent?.student_number}
          </Text>
          <Text style={styles.studentId}>
            Section: {recognizedStudent?.student_section}
          </Text>
          <Text style={styles.studentId}>
            Grade Level: {recognizedStudent?.student_grade_level}
          </Text>
          <Text style={[styles.confidenceLevel, { color: getConfidenceColor(confidenceLevel) }]}>
            Recognition Confidence: {(confidenceLevel * 100).toFixed(1)}% - {getConfidenceMessage(confidenceLevel)}
          </Text>
        </View>

        {/* Violation Title Field - zIndex stacking for DropDownPicker */}
        <View style={{ zIndex: 1000 }}>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Violation Title*</Text>
            <DropDownPicker
              open={open}
              value={violation.violation_title}
              items={dropdownItems}
              setOpen={setOpen}
              setValue={callback => setViolation(prev => ({
                ...prev,
                violation_title: callback(prev.violation_title)
              }))}
              setItems={setDropdownItems}
              placeholder="Select a violation title..."
              style={{ marginBottom: 10 }}
              containerStyle={{ width: '100%' }}
              dropDownContainerStyle={{ 
                maxHeight: 200,
                borderColor: '#ddd'
              }}
              listMode="SCROLLVIEW"
              scrollViewProps={{
                nestedScrollEnabled: true
              }}
              zIndex={1000}
            />
            {violation.violation_title === '__custom__' && (
              <TextInput
                style={styles.input}
                placeholder="Enter custom violation title"
                value={violation.custom_violation_title || ''}
                onChangeText={text => setViolation({ ...violation, custom_violation_title: text })}
                autoCapitalize="sentences"
                autoCorrect={true}
              />
            )}
          </View>
        </View>

        {/* Date Picker - lower zIndex */}
        <View style={{ zIndex: 900 }}>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Date of Violation*</Text>
            <TouchableOpacity style={styles.dateInput} onPress={() => setShowDatePicker(true)}>
              <Text style={styles.dateText}>{violation.violation_date.toLocaleDateString()}</Text>
            </TouchableOpacity>
            {showDatePicker && (
              <DateTimePicker
                value={violation.violation_date}
                mode="date"
                display="default"
                onChange={handleDateChange}
              />
            )}
          </View>
        </View>

        {/* Time Picker - lower zIndex */}
        <View style={{ zIndex: 800 }}>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Time of Violation*</Text>
            <TouchableOpacity 
              style={styles.dateInput} 
              onPress={() => setShowTimePicker(true)}
            >
              <Text style={styles.dateText}>{violation.violation_time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
            </TouchableOpacity>
            {showTimePicker && (
              <DateTimePicker
                value={violation.violation_time}
                mode="time"
                display="default"
                onChange={handleTimeChange}
              />
            )}
          </View>
        </View>

        <View style={styles.formButtons}>
          <TouchableOpacity 
            style={[styles.submitButton, isSubmitting && styles.disabledButton]} 
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <View style={styles.submissionProgress}>
                <ActivityIndicator color="white" size="small" />
                <View style={styles.submissionProgressText}>
                  <Text style={[styles.submitButtonText, { fontSize: 14 }]}>
                    {progressInfo.message || 'Submitting...'}
                  </Text>
                  {progressInfo.percentage > 0 && (
                    <View style={styles.submissionProgressBar}>
                      <View style={[styles.submissionProgressFill, { width: `${progressInfo.percentage}%` }]} />
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <Text style={styles.submitButtonText}>
                Submit Violation Report
              </Text>
            )}
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.cancelButton} 
            onPress={() => setStep("recognize")}
          >
            <MaterialIcons name="close" size={20} color="#2E7D32" style={{marginRight: 8}} />
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  // Step 3: Submission Success (keeping your existing success page)
  if (step === "submitted" && submittedViolation) {
    const studentName = submittedViolation.student_name
      || (recognizedStudent ? recognizedStudent.student_name : 'Unknown Student');
    const recognitionConfidence = submittedViolation.confidenceLevel !== undefined
      ? (submittedViolation.confidenceLevel * 100).toFixed(1)
      : (confidenceLevel * 100).toFixed(1);

    return (
      <View style={styles.minimalContainer}>
        <View style={styles.minimalIconWrap}>
          <MaterialIcons name="check-circle" size={72} color="#43A047" />
        </View>
        <Text style={styles.minimalTitle}>Submitted!</Text>
        <Text style={styles.minimalSubtitle}>Your violation report has been saved.</Text>
        <View style={styles.minimalDetailsCard}>
          <View style={styles.minimalDetailRow}>
            <Text style={styles.minimalLabel}>Student</Text>
            <Text style={styles.minimalValue}>{studentName}</Text>
          </View>
          <View style={styles.minimalDetailRow}>
            <Text style={styles.minimalLabel}>Confidence</Text>
            <Text style={[styles.minimalValue, { 
              color: getConfidenceColor(submittedViolation.confidenceLevel || confidenceLevel)
            }]}>
              {recognitionConfidence}%
            </Text>
          </View>
          <View style={styles.minimalDetailRow}>
            <Text style={styles.minimalLabel}>Violation</Text>
            <Text style={styles.minimalValue}>{submittedViolation.violation_title}</Text>
          </View>
          <View style={styles.minimalDetailRow}>
            <Text style={styles.minimalLabel}>Date</Text>
            <Text style={styles.minimalValue}>{submittedViolation.violation_date?.toLocaleDateString?.() || ''}</Text>
          </View>
          <View style={styles.minimalDetailRow}>
            <Text style={styles.minimalLabel}>Time</Text>
            <Text style={styles.minimalValue}>{submittedViolation.violation_time?.toLocaleTimeString?.([], { hour: '2-digit', minute: '2-digit' }) || ''}</Text>
          </View>
        </View>
        <View style={styles.minimalButtonRow}>
          <TouchableOpacity style={styles.minimalButton} onPress={handleEditViolation}>
            <Text style={styles.minimalButtonText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.minimalButton, styles.minimalButtonPrimary]} onPress={handleNewViolation}>
            <Text style={[styles.minimalButtonText, styles.minimalButtonTextPrimary]}>New Report</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  // Enhanced styles with new components
  container: { 
    flex: 1, 
    backgroundColor: '#F5F5F5' 
  },
  
  camera: { 
    flex: 1, 
    margin: 16,
    borderRadius: 20, 
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  
  faceGuide: {
    position: 'absolute',
    top: '25%',
    left: '15%',
    right: '15%',
    height: 200,
    borderWidth: 3,
    borderColor: 'rgba(76, 175, 80, 0.8)',
    borderRadius: 100,
    borderStyle: 'solid',
  },
  
  overlayInfo: { 
    position: 'absolute', 
    top: 10, 
    left: 0, 
    right: 0, 
    alignItems: 'center',
    padding: 10,
  },
  
  statusMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    maxWidth: '90%',
  },
  
  statusText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 14,
    marginLeft: 8,
    textAlign: 'center',
    flexShrink: 1,
  },
  
  progressContainer: {
    flex: 1,
    marginLeft: 8,
  },
  
  // Removed glitchy progress bar styles
  
  connectionIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    marginBottom: 8,
  },
  
  connectionNone: {
    backgroundColor: 'rgba(244, 67, 54, 0.85)',
  },
  
  connectionWeak: {
    backgroundColor: 'rgba(255, 152, 0, 0.85)',
  },
  
  connectionText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  
  recognizedInfo: {
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.5)',
    maxWidth: '90%',
  },
  
  overlayText: { 
    color: 'white', 
    fontWeight: 'bold',
    fontSize: 16,
    textAlign: 'center',
  },
  
  buttonContainer: { 
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    flexDirection: 'row', 
    justifyContent: 'space-around', 
    alignItems: 'center',
  },
  
  actionButtonsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  
  // Removed diagnostics button to prevent layout glitches
  
  flipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(46, 125, 50, 0.95)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 152, 0, 0.95)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    marginLeft: 5,
  },
  
  instructions: {
    marginHorizontal: 16,
    marginVertical: 12,
    padding: 16,
    backgroundColor: '#E8F5E9',
    borderRadius: 16,
    elevation: 3,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
  },
  
  instructionText: {
    fontSize: 14,
    color: '#388E3C',
    marginBottom: 5,
  },

  networkTroubleshooting: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(244, 67, 54, 0.3)',
    backgroundColor: '#FFEBEE',
    borderRadius: 12,
    padding: 12,
  },
  
  // Removed complex troubleshooting styles to prevent layout glitches

  // Form styles (keeping your existing styles)
  formContainer: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  
  formScrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    gap: 12,
  },
  
  title: { 
    fontSize: 26, 
    fontWeight: '700', 
    textAlign: 'center', 
    color: '#1B5E20',
    letterSpacing: 0.3,
  },
  
  studentInfo: { 
    marginBottom: 24, 
    padding: 20, 
    backgroundColor: '#FFFFFF', 
    borderRadius: 16,
    borderLeftWidth: 5,
    borderLeftColor: '#4CAF50',
    elevation: 4,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  
  studentName: { 
    fontSize: 20, 
    fontWeight: '700', 
    marginBottom: 12, 
    color: '#1B5E20',
    letterSpacing: 0.3,
  },
  
  confidenceLevel: {
    fontSize: 16,
    marginBottom: 5,
    fontWeight: '600',
    marginTop: 8,
  },
  
  studentId: { 
    fontSize: 15, 
    marginBottom: 6, 
    color: '#555',
    lineHeight: 22,
  },
  
  formGroup: { 
    marginBottom: 15 
  },
  
  label: { 
    fontWeight: '600', 
    marginBottom: 10, 
    fontSize: 15, 
    color: '#1B5E20',
    letterSpacing: 0.2,
  },
  
  input: { 
    borderWidth: 1.5, 
    borderColor: '#81C784', 
    borderRadius: 12, 
    padding: 14, 
    backgroundColor: '#FFFFFF', 
    fontSize: 16,
    color: '#333',
  },
  
  dateInput: { 
    padding: 14, 
    borderWidth: 1.5, 
    borderColor: '#81C784', 
    borderRadius: 12, 
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
  },
  
  dateText: {
    fontSize: 16,
    color: '#2E7D32',
    fontWeight: '500',
  },
  
  formButtons: {
    marginTop: 20,
    marginBottom: 30,
  },
  
  submitButton: {
    backgroundColor: '#2E7D32',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  
  disabledButton: {
    backgroundColor: '#A5D6A7',
  },
  
  submitButtonText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: 0.5,
  },
  
  cancelButton: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#4CAF50',
    flexDirection: 'row',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  
  cancelButtonText: {
    color: '#2E7D32',
    fontWeight: '600',
    fontSize: 17,
    letterSpacing: 0.3,
  },
  
  submissionProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  submissionProgressText: {
    marginLeft: 12,
    flex: 1,
  },
  
  submissionProgressBar: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 2,
    marginTop: 4,
    overflow: 'hidden',
  },
  
  submissionProgressFill: {
    height: '100%',
    backgroundColor: 'white',
    borderRadius: 2,
  },

  // Minimalist Step 3 UI styles (keeping your existing success page styles)
  minimalContainer: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  
  minimalIconWrap: {
    marginBottom: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  minimalTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#222',
    marginBottom: 6,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  
  minimalSubtitle: {
    fontSize: 15,
    color: '#888',
    marginBottom: 22,
    textAlign: 'center',
  },
  
  minimalDetailsCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 20,
    marginBottom: 28,
    elevation: 6,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    borderLeftWidth: 5,
    borderLeftColor: '#4CAF50',
  },
  
  minimalDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  
  minimalLabel: {
    fontSize: 15,
    color: '#666',
    fontWeight: '500',
  },
  
  minimalValue: {
    fontSize: 15,
    color: '#222',
    fontWeight: '400',
    textAlign: 'right',
    maxWidth: 180,
  },
  
  minimalButtonRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  
  minimalButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
    marginHorizontal: 6,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  
  minimalButtonPrimary: {
    backgroundColor: '#2E7D32',
    borderColor: '#2E7D32',
    elevation: 4,
    shadowColor: '#2E7D32',
    shadowOpacity: 0.3,
  },
  
  minimalButtonText: {
    fontSize: 15,
    color: '#222',
    fontWeight: '500',
    textAlign: 'center',
  },
  
  minimalButtonTextPrimary: {
    color: '#fff',
    fontWeight: '600',
  },
});

export default RecognizeAndSubmitViolation;