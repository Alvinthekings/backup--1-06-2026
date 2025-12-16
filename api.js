import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Check if we're in development mode
const __DEV__ = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV === 'development';

// Laravel API (your existing backend) - using production domain
export const BASE_URL = 'https://www.edusphere-nsms.com/api';

// Flask encoder API - with fallback options
const FLASK_URLS = [
  'https://143.198.208.141:5000',  // Primary HTTPS server (if available)
  'http://143.198.208.141:5000',   // Fallback HTTP server (for development/testing)
  // Add additional backup servers here
];

// Production-safe URL selection
export const FLASK_URL = __DEV__ ? 'http://localhost:5000' : FLASK_URLS[0];

// Production environment detection
const IS_PRODUCTION = !__DEV__ && (typeof navigator !== 'undefined' && navigator.product === 'ReactNative');

console.log('[DEBUG] Environment:', __DEV__ ? 'DEVELOPMENT' : 'PRODUCTION');
console.log('[DEBUG] Flask URL selected:', FLASK_URL);

// Network connectivity check for mobile data issues
export const checkNetworkConnectivity = async () => {
  try {
    console.log('[DEBUG] Checking network connectivity...');
    const response = await axios.get(`${BASE_URL}/health-check`, {
      timeout: 10000,
      headers: { 'Content-Type': 'application/json' }
    });
    console.log('[DEBUG] Network connectivity: OK');
    return { connected: true, response: response.status };
  } catch (error) {
    console.log('[DEBUG] Network connectivity check failed:', {
      message: error.message,
      code: error.code,
      status: error.response?.status
    });
    return { 
      connected: false, 
      error: error.message,
      code: error.code,
      isMobileDataIssue: error.code === 'NETWORK_ERROR' || error.message?.includes('Network request failed')
    };
  }
};

const client = axios.create({
  baseURL: BASE_URL,  
  timeout: 45000, // Increased timeout for mobile networks
  headers: { 'Content-Type': 'application/json' },
});

// ✅ Interceptor: attach token if available
client.interceptors.request.use(
  async (config) => {
    const token = await AsyncStorage.getItem('authToken');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Create a more robust client for Laravel requests
const flaskClient = axios.create({
  baseURL: FLASK_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
  validateStatus: function (status) {
    return status < 500;
  }
});

// Add Laravel client with authentication
const laravelClient = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Add auth interceptor for Laravel client
laravelClient.interceptors.request.use(
  async (config) => {
    const token = await AsyncStorage.getItem('authToken');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Add debug log to every API call
export const login = async (email, password) => {
  try {
    console.log('[DEBUG] Calling /login with:', { email });
    const deviceName = 'react-native-app';
    const { data } = await client.post('/login', { 
      email, 
      password,
      device_name: deviceName 
    });
    console.log('[DEBUG] /login response:', data);
    return data;
  } catch (error) {
    console.log('[DEBUG] /login error:', error.response?.data || error.message);
    return { 
      error: true, 
      message: error.response?.data?.message || error.response?.data?.error || 'Login failed' 
    };
  }
};

// ✅ Call Laravel Flask proxy (primary method for production)
export const encodeFace = async (imageBase64, progressCallback = null) => {
  console.log('[DEBUG] Starting encodeFace...');
  console.log('[DEBUG] Environment:', __DEV__ ? 'DEVELOPMENT' : 'PRODUCTION');
  console.log('[DEBUG] Platform:', require('react-native').Platform.OS);
  
  // Progress feedback helper - reduced frequency to prevent glitches
  let lastProgressUpdate = 0;
  const updateProgress = (message, percentage = 0) => {
    console.log(`[PROGRESS] ${percentage}% - ${message}`);
    // Only call progress callback if significant change (prevent UI flickering)
    if (progressCallback && (percentage - lastProgressUpdate >= 25 || percentage === 100 || percentage === 0)) {
      progressCallback({ message, percentage, stage: 'encoding' });
      lastProgressUpdate = percentage;
    }
  };

  
  if (!imageBase64) {
    console.log('[DEBUG] No imageBase64 provided!');

    return { error: true, message: 'No image data provided' };
  }
  
  console.log('[DEBUG] imageBase64 (first 100 chars):', imageBase64.substring(0, 100));
  
  // Convert base64 to FormData (React Native compatible)
  const formData = new FormData();
  
  // React Native FormData approach - no Blob needed
  try {
    // Clean the base64 data
    const base64Data = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
    
    // Create a file-like object for React Native FormData
    const imageFile = {
      uri: `data:image/jpeg;base64,${base64Data}`,
      type: 'image/jpeg',
      name: 'face.jpg',
    };
    
    formData.append('image', imageFile);
    
    console.log('[DEBUG] Created FormData with image file, base64 length:', base64Data.length);
  } catch (error) {
    console.error('[DEBUG] Error creating FormData:', error);
    return { error: true, message: 'Invalid image data' };
  }
  
  // Try multiple approaches for maximum compatibility
  const base64Data = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
  
  // Prioritize Laravel proxy in production for security and reliability
  const attempts = IS_PRODUCTION ? [
    { 
      type: 'laravel_flask_proxy_json', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: false,
      description: 'Laravel proxy to Flask (JSON) - PRODUCTION PREFERRED'
    },
    { 
      type: 'laravel_flask_proxy', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: true,
      description: 'Laravel proxy to Flask (FormData) - PRODUCTION FALLBACK'
    }
  ] : [
    // Development: Try direct connection first for faster debugging
    { 
      type: 'flask_direct_json', 
      url: FLASK_URL, 
      endpoint: '/encode',
      useFormData: false,
      description: 'Direct Flask connection (JSON) - DEV'
    },
    { 
      type: 'laravel_flask_proxy_json', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: false,
      description: 'Laravel proxy to Flask (JSON) - DEV FALLBACK'
    },
    { 
      type: 'flask_direct', 
      url: FLASK_URL, 
      endpoint: '/encode',
      useFormData: true,
      description: 'Direct Flask connection (FormData) - DEV FALLBACK 2'
    },
    { 
      type: 'laravel_flask_proxy', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: true,
      description: 'Laravel proxy to Flask (FormData) - DEV FALLBACK 3'
    }
  ];
  
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    console.log(`[DEBUG] Attempt ${i + 1}/${attempts.length}: ${attempt.description} - ${attempt.url}${attempt.endpoint}`);
    
    // Only update progress on first and last attempts to prevent glitches
    if (i === 0 || i === attempts.length - 1) {
      updateProgress(`Connecting to server (${i + 1}/${attempts.length})...`, i === 0 ? 40 : 80);
    }
    
    try {
      const requestConfig = {
        method: 'POST',
        url: `${attempt.url}${attempt.endpoint}`,
        timeout: 30000,
        headers: {}
      };
      
      // Add auth token for Laravel requests
      if (attempt.type.includes('laravel')) {
        const token = await AsyncStorage.getItem('authToken');
        if (token) {
          requestConfig.headers['Authorization'] = `Bearer ${token}`;
        }
      }
      
      // Configure request data and headers based on method
      if (attempt.useFormData) {
        requestConfig.data = formData;
        requestConfig.headers['Content-Type'] = 'multipart/form-data';
      } else {
        // JSON approach - send base64 directly
        requestConfig.data = { 
          image_base64: base64Data,
          format: 'base64'
        };
        requestConfig.headers['Content-Type'] = 'application/json';
      }
      
      const response = await axios(requestConfig);
      console.log(`[DEBUG] SUCCESS with ${attempt.description}`);
      console.log('[DEBUG] Response status:', response.status);
      console.log('[DEBUG] Response headers:', response.headers);
      console.log('[DEBUG] Response data keys:', Object.keys(response.data || {}));
      console.log('[DEBUG] Response data:', response.data);

      
      // Handle Laravel proxy response format
      if (attempt.type.includes('laravel')) {
        // Laravel proxy returns Flask response directly
        const data = response.data;
        if (data.encoding && Array.isArray(data.encoding)) {
          updateProgress('Face encoding completed successfully!', 100);
          return {
            encoding: data.encoding,
            confidence: data.confidence || 0.8,
            landmarks: data.landmarks || null,
            bbox: data.bbox || null,
            success: true
          };
        } else if (data.error) {
          console.log('[DEBUG] Laravel proxy returned Flask error:', data.error);
          continue; // Try next method
        }
      }
      
      // Handle direct Flask response
      if (attempt.type.includes('flask_direct')) {
        const data = response.data;
        if (data.encoding && Array.isArray(data.encoding)) {
          updateProgress('Face encoding completed successfully!', 100);
          return {
            encoding: data.encoding,
            confidence: data.confidence || 0.8,
            landmarks: data.landmarks || null,
            bbox: data.bbox || null,
            success: true
          };
        } else if (data.error) {
          console.log('[DEBUG] Flask direct returned error:', data.error);
          continue; // Try next method
        }
        return data;
      }
      
      return response.data;
      
    } catch (error) {
      console.log(`[DEBUG] FAILED with ${attempt.description}:`, error.code || error.message);
      console.log('[DEBUG] Error details:', {
        code: error.code,
        message: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText,
        responseData: error.response?.data,
        hasResponse: !!error.response,
        hasRequest: !!error.request,
        requestURL: error.config?.url,
        requestMethod: error.config?.method,
        isProduction: IS_PRODUCTION,
        environment: __DEV__ ? 'DEVELOPMENT' : 'PRODUCTION'
      });
      
      // Production-specific error analysis
      if (IS_PRODUCTION) {
        if (error.message?.includes('Network request failed')) {
          console.log('[PRODUCTION ERROR] Network request failed - possible HTTPS/HTTP mixed content issue');
        }
        if (error.code === 'NETWORK_ERROR' && attempt.url.startsWith('http:')) {
          console.log('[PRODUCTION ERROR] HTTP connection blocked in production - use HTTPS or Laravel proxy');
        }
      }
      
      if (error.response?.status === 503) {
        console.log('[DEBUG] Service unavailable (503) - Flask server may be down');
      }
      if (error.response?.status === 401) {
        console.log('[DEBUG] Unauthorized (401) - check authentication token');
      }
      if (error.code === 'NETWORK_ERROR' || error.code === 'ERR_NETWORK') {
        console.log('[DEBUG] Network error - connection failed');
      }
      if (error.message?.includes('Network request failed')) {
        console.log('[DEBUG] Network request failed - possible network/firewall issue');
      }
      
      // Continue to next attempt unless this is the last one
      if (i === attempts.length - 1) {
        const msg = error.response?.data?.error || error.message || 'All face encoding methods failed';
        return { error: true, message: msg, errorCode: error.code };
      }
    }
  }
  
  return { error: true, message: 'All face encoding methods failed' };
};


// ✅ Face recognition with detailed logs and progress feedback
export const recognizeFace = async (faceEncoding, threshold = 0.6, progressCallback = null) => {
  console.log('[DEBUG] Calling /recognize-face with threshold:', threshold);
  
  // Minimal progress feedback to prevent glitches
  const updateProgress = (message, percentage = 0) => {
    console.log(`[PROGRESS] ${percentage}% - ${message}`);
    // Only update on completion to prevent UI flickering
    if (progressCallback && (percentage === 100 || percentage === 0)) {
      progressCallback({ message, percentage, stage: 'recognition' });
    }
  };
  
  try {
    
    const { data } = await client.post('/recognize-face', {
      face_encoding: faceEncoding,
      confidence_threshold: threshold,
    });
    
    console.log('[DEBUG] /recognize-face response:', data);
    updateProgress('Face recognition completed!', 100);
    return data;
  } catch (error) {
    console.log('[DEBUG] /recognize-face error:', error.response?.data || error.message);
    const msg =
      error.response?.data?.error ||
      error.response?.data?.message ||
      error.message ||
      'Face recognition failed';
    return { error: true, message: msg };
  }
};

// ✅ Submit violation with retry logic for mobile networks and progress feedback
export const submitViolation = async (violation, retryCount = 0, progressCallback = null) => {
  const maxRetries = 3;
  
  // Simplified progress feedback
  const updateProgress = (message, percentage = 0) => {
    console.log(`[PROGRESS] ${percentage}% - ${message}`);
    // Only update on major milestones to prevent UI glitches
    if (progressCallback && (percentage === 0 || percentage === 50 || percentage === 100)) {
      progressCallback({ message, percentage, stage: 'submission' });
    }
  };
  
  try {
    const formattedDate = new Date(violation.violation_date).toISOString().split('T')[0];
    const formattedTime = new Date(violation.violation_time).toTimeString().split(' ')[0];
    const violationTitle = violation.violation_title || violation.title;
    const violationData = {
      student_id: violation.student_id,
      title: violationTitle,
      violation_type: violationTitle,
      violation_date: formattedDate,
      violation_time: formattedTime,
      severity: 'minor',
      allowDuplicate: violation.allowDuplicate || false
    };
    console.log(`[DEBUG] Calling /discipline-officer/violations (attempt ${retryCount + 1}/${maxRetries + 1}) with:`, violationData);
    
    updateProgress(`Submitting violation...`, 50);
    
    // Create a new client instance with longer timeout for this request
    const violationClient = axios.create({
      baseURL: BASE_URL,
      timeout: 60000, // 60 seconds for mobile networks
      headers: { 'Content-Type': 'application/json' },
    });
    
    // Add auth interceptor
    const token = await AsyncStorage.getItem('authToken');
    if (token) {
      violationClient.defaults.headers['Authorization'] = `Bearer ${token}`;
    }
    
    const { data } = await violationClient.post('/discipline-officer/violations', violationData);
    console.log('[DEBUG] /discipline-officer/violations response:', data);
    
    updateProgress('Submitted successfully!', 100);
    return data;
  } catch (error) {
    console.log(`[DEBUG] /discipline-officer/violations error (attempt ${retryCount + 1}):`, {
      message: error.message,
      code: error.code,
      status: error.response?.status,
      data: error.response?.data,
      isNetworkError: error.code === 'NETWORK_ERROR' || error.code === 'ECONNABORTED' || error.message?.includes('Network request failed')
    });
    
    // Handle duplicate violation response
    if (error.response?.status === 409) {
      return error.response.data;
    }
    
    // Retry logic for network errors on mobile
    const isNetworkError = error.code === 'NETWORK_ERROR' || 
                          error.code === 'ECONNABORTED' || 
                          error.code === 'ERR_NETWORK' ||
                          error.message?.includes('Network request failed') ||
                          error.message?.includes('timeout');
    
    if (isNetworkError && retryCount < maxRetries) {
      const retryDelay = (retryCount + 1) * 2;
      console.log(`[DEBUG] Network error detected, retrying in ${retryDelay} seconds...`);
      updateProgress(`Network error. Retrying...`, 20);
      
      // Simple retry delay without glitchy countdown
      updateProgress(`Retrying in ${retryDelay} seconds...`, 20);
      await new Promise(resolve => setTimeout(resolve, retryDelay * 1000));
      
      return submitViolation(violation, retryCount + 1, progressCallback);
    }
    
    // If all retries failed or non-network error
    const errorMessage = error.response?.data?.message || 
                        error.response?.data?.error || 
                        (isNetworkError ? 'Network connection failed. Please check your internet connection and try again.' : 'Failed to submit violation');
    
    return {
      error: true,
      message: errorMessage,
      code: error.code,
      isNetworkError
    };
  }
};

// ✅ Check duplicate violation
export const checkDuplicateViolation = async (violationData) => {
  try {
    const formattedTime = new Date(violationData.violation_time).toTimeString().split(' ')[0];
    const requestData = {
      student_id: violationData.student_id,
      violation_type: violationData.violation_type,
      date: violationData.date,
      time: formattedTime
    };
    console.log('[DEBUG] Calling /violations/check-duplicate with:', requestData);
    const response = await axios.post(`${BASE_URL}/violations/check-duplicate`, requestData, {
      timeout: 10000,
      headers: { 'Content-Type': 'application/json' }
    });
    console.log('[DEBUG] /violations/check-duplicate response:', response.data);
    if (typeof response.data.is_duplicate === 'boolean') {
      return response.data.is_duplicate;
    } else {
      console.error('Invalid response format:', response.data);
      return false;
    }
  } catch (error) {
    console.log('[DEBUG] /violations/check-duplicate error:', error.response?.data || error.message);
    if (error.code === 'ECONNABORTED') {
      console.log('Request timeout');
    }
    if (error.response && error.response.status === 422) {
      try {
        const requestDataWithoutTime = {
          student_id: violationData.student_id,
          violation_type: violationData.violation_type,
          date: violationData.date
        };
        console.log('[DEBUG] Retrying /violations/check-duplicate without time:', requestDataWithoutTime);
        const retryResponse = await axios.post(`${BASE_URL}/violations/check-duplicate`, requestDataWithoutTime, {
          timeout: 10000,
          headers: { 'Content-Type': 'application/json' }
        });
        if (typeof retryResponse.data.is_duplicate === 'boolean') {
          return retryResponse.data.is_duplicate;
        }
      } catch (retryError) {
        console.log('[DEBUG] Retry /violations/check-duplicate error:', retryError.response?.data || retryError.message);
      }
    }
    return false;
  }
};

// ✅ Logout
export const logout = async () => {
  try {
    const { data } = await client.post('/logout');
    return data;
  } catch (error) {
    return { 
      error: true, 
      message: error.response?.data?.message || 'Logout failed' 
    };
  }
};
