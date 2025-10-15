const API_KEY = 'ak_ad275c40a2941c58f0630cefd54d9794fc03b531cdde90a2';
const BASE_URL = 'https://assessment.ksensetech.com/api';

async function fetchWithRetry(url, options, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url, options);
      
      if (response.status === 429) {
        await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        continue;
      }
      
      if (response.status >= 500) {
        await new Promise(resolve => setTimeout(resolve, 500 * (i + 1)));
        continue;
      }
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      return await response.json();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (i + 1)));
    }
  }
}

async function fetchAllPatients() {
  const allPatients = [];
  let page = 1;
  let hasNext = true;
  
  while (hasNext) {
    const data = await fetchWithRetry(
      `${BASE_URL}/patients?page=${page}&limit=10`,
      {
        headers: {
          'x-api-key': API_KEY
        }
      }
    );
    
    allPatients.push(...data.data);
    hasNext = data.pagination.hasNext;
    page++;
    
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  
  return allPatients;
}

function parseBP(bp) {
  if (!bp || typeof bp !== 'string') return null;
  
  const parts = bp.split('/');
  if (parts.length !== 2) return null;
  
  const systolic = parseInt(parts[0]);
  const diastolic = parseInt(parts[1]);
  
  if (isNaN(systolic) || isNaN(diastolic)) return null;
  
  return { systolic, diastolic };
}

function calculateBPRisk(bp) {
  const parsed = parseBP(bp);
  if (!parsed) return { score: 0, invalid: true };
  
  const { systolic, diastolic } = parsed;
  
  if (systolic >= 140 || diastolic >= 90) {
    return { score: 4, invalid: false };
  }
  
  if (systolic >= 130 || diastolic >= 80) {
    return { score: 3, invalid: false };
  }
  
  if (systolic >= 120 && systolic <= 129 && diastolic < 80) {
    return { score: 2, invalid: false };
  }
  
  if (systolic < 120 && diastolic < 80) {
    return { score: 1, invalid: false };
  }
  
  return { score: 0, invalid: true };
}

function calculateTempRisk(temp) {
  const temperature = parseFloat(temp);
  
  if (isNaN(temperature) || temp === null || temp === undefined || temp === '') {
    return { score: 0, invalid: true };
  }
  
  if (temperature >= 101.0) {
    return { score: 2, invalid: false };
  }
  
  if (temperature >= 99.6) {
    return { score: 1, invalid: false };
  }
  
  return { score: 0, invalid: false };
}

function calculateAgeRisk(age) {
  const ageNum = parseInt(age);
  
  if (isNaN(ageNum) || age === null || age === undefined || age === '') {
    return { score: 0, invalid: true };
  }
  
  if (ageNum > 65) {
    return { score: 2, invalid: false };
  }
  
  if (ageNum >= 40) {
    return { score: 1, invalid: false };
  }
  
  return { score: 1, invalid: false };
}

function processPatients(patients) {
  const highRisk = [];
  const fever = [];
  const dataQuality = [];
  
  for (const patient of patients) {
    const bpRisk = calculateBPRisk(patient.blood_pressure);
    const tempRisk = calculateTempRisk(patient.temperature);
    const ageRisk = calculateAgeRisk(patient.age);
    
    const totalRisk = bpRisk.score + tempRisk.score + ageRisk.score;
    
    if (totalRisk >= 4) {
      highRisk.push(patient.patient_id);
    }
    
    const temp = parseFloat(patient.temperature);
    if (!isNaN(temp) && temp >= 99.6) {
      fever.push(patient.patient_id);
    }
    
    if (bpRisk.invalid || tempRisk.invalid || ageRisk.invalid) {
      dataQuality.push(patient.patient_id);
    }
  }
  
  return { highRisk, fever, dataQuality };
}

async function submitAssessment(highRisk, fever, dataQuality) {
  const response = await fetchWithRetry(
    `${BASE_URL}/submit-assessment`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        high_risk_patients: highRisk,
        fever_patients: fever,
        data_quality_issues: dataQuality
      })
    }
  );
  
  return response;
}

async function main() {
  try {
    console.log('Fetching patient data...');
    const patients = await fetchAllPatients();
    console.log(`Fetched ${patients.length} patients`);
    
    console.log('Processing patients...');
    const { highRisk, fever, dataQuality } = processPatients(patients);
    
    console.log(`High-risk patients: ${highRisk.length}`);
    console.log(`Fever patients: ${fever.length}`);
    console.log(`Data quality issues: ${dataQuality.length}`);
    
    console.log('\nSubmitting assessment...');
    const result = await submitAssessment(highRisk, fever, dataQuality);
    
    console.log('\n=== RESULTS ===');
    console.log(JSON.stringify(result, null, 2));
    
  } catch (error) {
    console.error('Error:', error);
  }
}

main();