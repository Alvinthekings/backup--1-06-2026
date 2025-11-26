import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Laravel API (your existing backend)
export const BASE_URL = 'https://www.edusphere-nsms.com/api';

// Check if we're in development mode
const __DEV__ = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV === 'development';

// Flask encoder API - with fallback options
const FLASK_URLS = [
  'http://143.198.208.141:5000',  // Primary server
  // Add your HTTPS Flask URL here if available
  // 'https://your-flask-server.herokuapp.com',
];

export const FLASK_URL = __DEV__ ? 'http://localhost:5000' : FLASK_URLS[0];

console.log('[DEBUG] Environment:', __DEV__ ? 'DEVELOPMENT' : 'PRODUCTION');
console.log('[DEBUG] Flask URL selected:', FLASK_URL);

const client = axios.create({
  baseURL: BASE_URL,  
  timeout: 20000,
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
export const encodeFace = async (imageBase64) => {
  console.log('[DEBUG] Starting encodeFace...');
  console.log('[DEBUG] Environment:', __DEV__ ? 'DEVELOPMENT' : 'PRODUCTION');
  console.log('[DEBUG] Platform:', require('react-native').Platform.OS);
  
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
  
  const attempts = [
    { 
      type: 'laravel_flask_proxy', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: true,
      description: 'Laravel proxy to Flask (FormData)'
    },
    { 
      type: 'laravel_flask_proxy_json', 
      url: BASE_URL, 
      endpoint: '/face/encode',
      useFormData: false,
      description: 'Laravel proxy to Flask (JSON)'
    },
    { 
      type: 'flask_direct', 
      url: FLASK_URL, 
      endpoint: '/encode',
      useFormData: true,
      description: 'Direct Flask connection (FormData)'
    },
    { 
      type: 'flask_direct_json', 
      url: FLASK_URL, 
      endpoint: '/encode',
      useFormData: false,
      description: 'Direct Flask connection (JSON)'
    }
  ];
  
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    console.log(`[DEBUG] Attempt ${i + 1}/${attempts.length}: ${attempt.description} - ${attempt.url}${attempt.endpoint}`);
    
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
        requestMethod: error.config?.method
      });
      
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


// ✅ Face recognition with detailed logs
export const recognizeFace = async (faceEncoding, threshold = 0.6) => {
  console.log('[DEBUG] Calling /recognize-face with threshold:', threshold);
  try {
    const { data } = await client.post('/recognize-face', {
      face_encoding: faceEncoding,
      confidence_threshold: threshold,
    });
    console.log('[DEBUG] /recognize-face response:', data);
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

// ✅ Submit violation
export const submitViolation = async (violation) => {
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
    console.log('[DEBUG] Calling /discipline-officer/violations with:', violationData);
    const { data } = await client.post('/discipline-officer/violations', violationData);
    console.log('[DEBUG] /discipline-officer/violations response:', data);
    return data;
  } catch (error) {
    console.log('[DEBUG] /discipline-officer/violations error:', error.response?.data || error.message);
    if (error.response?.status === 409) {
      return error.response.data;
    }
    throw error;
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
