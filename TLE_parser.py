"""
Created on Thu Dec 10 06:41:15 2026

@author: Ehaab
"""
import numpy as np
from pathlib import Path
import matplotlib.pyplot as plt

def solve_kepler(M, e, tol=1e-12, max_iter=100):
  import numpy as np
  E = M
  for j in range(max_iter):
    g = E - e * np.sin(E) - M
    g_prime = 1.0 - e * np.cos(E)
    delta = g / g_prime
    E = E - delta

    if np.all(np.abs(delta) < tol):
      break

  return E

def true_anomaly_from_E(E, e):
    denominator = 1 - e * np.cos(E)
    cos_nu = (np.cos(E) - e) / denominator
    sin_nu = np.sqrt(1 - e**2) * np.sin(E) / denominator
    nu = float(np.arctan2(sin_nu, cos_nu) % (2 * np.pi))
    return 0.0 if nu == 2 * np.pi else nu


def Perifocal2Inertial(inc,RAAN,argPer):
    import numpy as np
    C11 = float(np.cos(RAAN)*np.cos(argPer) - np.sin(RAAN)*np.cos(inc)*np.sin(argPer))
    C12 = float(-np.cos(RAAN)*np.sin(argPer) - np.sin(RAAN)*np.cos(inc)*np.cos(argPer))
    C13 = float(np.sin(RAAN)*np.sin(inc))
    
    C21 = float(np.sin(RAAN)*np.cos(argPer) + np.cos(RAAN)*np.cos(inc)*np.sin(argPer))
    C22 = float(-np.sin(RAAN)*np.sin(argPer) + np.cos(RAAN)*np.cos(inc)*np.cos(argPer))
    C23 = float(-np.cos(RAAN)*np.sin(inc))
    
    C31 = float(np.sin(inc)*np.sin(argPer))
    C32 = float(np.sin(inc)*np.cos(argPer))
    C33 = float(np.cos(inc))
    
    C= [[C11, C12, C13], [C21, C22, C23], [C31, C32, C33]]
    return C

TLE_FILE = Path(__file__).resolve().with_name("TLE_values.txt")
satCatNo = []
inclinations = []
epochs = []
raans = []
eccentricities = []
argumentsOfPerigee = []
meanAnomalies = []
meanMotions = []
semimajor = []
true_anomaly = []
inertial_positions = []
inertial_velocities = []
mu = 3.986E14
timeStep = 5e-5
Z_G = np.array([[0], [0], [1]])
R_e = 6378137.0  
J2 = 1.083e-3
hoots_distance = 50e3  
threshold_distance = 5e3



with open(TLE_FILE, "r", encoding="utf-8") as file:
    i = 0

    for line in file:
        if not line.startswith(f"{i} "):
            raise ValueError(f"Expected a TLE line starting with {i}.")
        if i == 0:
            i = i + 1
        elif i == 1:
            first_line = line
            sat_number = first_line[2:7].strip()
            epoch = first_line[20:32]
            i = i + 1
        elif i == 2:
            second_line = line
            if second_line[2:7].strip() != sat_number:
                raise ValueError(f"Catalogue numbers disagree for {sat_number}.")

            inclination = float(second_line[8:16])
            raan = float(second_line[17:25])
            eccentricity = float("0." + second_line[26:33])
            argument = float(second_line[34:42])
            anomaly = float(second_line[43:51])
            motion = float(second_line[52:63])* 2*np.pi/(24*3600)
            semimajor_axis = float((mu/motion**2)**(1/3))
            E = solve_kepler(np.radians(anomaly), eccentricity, 1e-15, 1000)
            
            true_an = true_anomaly_from_E(E, eccentricity)
            
            satCatNo.append(sat_number)
            epochs.append(round(float(epoch),3))
            inclinations.append(inclination)
            raans.append(raan)
            eccentricities.append(eccentricity)
            argumentsOfPerigee.append(argument)
            meanAnomalies.append(anomaly)
            meanMotions.append(motion)
            semimajor.append(semimajor_axis)
            true_anomaly.append(true_an)
            i = 0
SatQty = len(satCatNo)


if i != 0:
    raise ValueError("The file ends with an incomplete TLE record.")

print(f"Parsed {SatQty:,} TLE records.")
stored_positions = []
stored_positions_temp = []
stored_epochs = []
stored_epochs_temp = []

for k in range(SatQty):
    p = semimajor[k] * (1 - eccentricities[k]**2)
    r = p / (1 + eccentricities[k] * np.cos(true_anomaly[k]))
    C = np.array(Perifocal2Inertial(np.radians(inclinations[k]), np.radians(raans[k]),
                                    np.radians(argumentsOfPerigee[k])))
    r_perifocal = np.array([[r*np.cos(true_anomaly[k])], [r*np.sin(true_anomaly[k])], [0]])
    r_inertial = C @ r_perifocal

    
    inertial_positions.append(r_inertial)
    

    v_perifocal = np.sqrt(mu / p) * np.array([[-np.sin(true_anomaly[k])],
                                            [eccentricities[k] + np.cos(true_anomaly[k])], [0]])
    v_inertial = C @ v_perifocal
    inertial_velocities.append(v_inertial)
    
    

n = SatQty
Conjunction_matrix = np.zeros((n, n))



for i in range(0, SatQty):
    for j in range(i+1, SatQty):
        a1 = semimajor[i]
        e1 = eccentricities[i]
        
        a2 = semimajor[j]
        e2 = eccentricities[j]
        
        perigee1 = a1 * (1 - e1)
        apogee1 = a1 * (1 + e1)
        
        perigee2 = a2 * (1 - e2)
        apogee2 = a2 * (1 + e2)
        
        q = np.maximum(perigee1,perigee2)
        Q = np.minimum(apogee1, apogee2)

        if q - Q> hoots_distance:
            Conjunction_matrix[i,j] = 0
        else:
            Conjunction_matrix[i,j] = 1
            Conjunction_matrix[j,i] = 1
          

latest_epoch = np.max(epochs)
target_epoch = latest_epoch + 7
    
for j in range(SatQty):

    epoch = epochs[j]
    print(target_epoch-epoch)
    stored_positions_temp = []
    if any(Conjunction_matrix[j, 0:SatQty]) > 0: 
        new_v = inertial_velocities[j]
        new_r = inertial_positions[j]
        while epoch < target_epoch:
            epoch = epoch + timeStep
            radius = np.linalg.norm(new_r)
            z = (new_r.T @ Z_G).item()
            
            acceleration_J2 = (3 * mu * J2 * R_e**2 / (2 * radius**5) *
                               ((5 * (z / radius)**2 - 1) * new_r - 2 * z * Z_G))
            acceleration = (-mu/(np.linalg.norm(new_r)**3)) * new_r + acceleration_J2

            new_v = acceleration* (timeStep  * 24* 3600) + new_v
            new_r = new_v*  (timeStep  * 24* 3600)  + new_r
            
            if epoch >= latest_epoch:
                stored_epochs_temp.append(epoch)
                stored_positions_temp.append(new_r)
        stored_positions.append(stored_positions_temp)
        stored_epochs.append(stored_epochs_temp)


    
x = []
y= []
z = []
idx = 0
for i in range(idx,len(stored_positions[idx])):
    x.append(stored_positions[idx][i][0][0])
    y.append(stored_positions[idx][i][1][0])
    z.append(stored_positions[idx][i][2][0])
        
fig = plt.figure(figsize=(8, 6))
ax = fig.add_subplot(111, projection='3d')       
ax.plot(x,y,z)

high_risk = []
relative_distace = []
for i in range(0,SatQty): 
    for j in range(i, SatQty):
        if Conjunction_matrix[i, j] == 1:
            relative_distace_temp = []
            for k in range(0,len(np.array(stored_positions[i]))):
                displacement = np.array(stored_positions[i][k])-np.array(stored_positions[j][k])

                relative_distace_temp.append(np.linalg.norm(displacement[i]))
                if np.linalg.norm(displacement) < threshold_distance:
                    high_risk.append([i, j])
                    break
            relative_distace.append(relative_distace_temp)
        
        

    
    