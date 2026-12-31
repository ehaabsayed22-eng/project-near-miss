"""
Created on Thu Dec 10 06:41:15 2026

@author: Ehaab
"""
import numpy as np
from pathlib import Path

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
            epoch = first_line[18:32]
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
            epochs.append(epoch)
            inclinations.append(inclination)
            raans.append(raan)
            eccentricities.append(eccentricity)
            argumentsOfPerigee.append(argument)
            meanAnomalies.append(anomaly)
            meanMotions.append(motion)
            semimajor.append(semimajor_axis)
            true_anomaly.append(true_an)
            i = 0

if i != 0:
    raise ValueError("The file ends with an incomplete TLE record.")

print(f"Parsed {len(satCatNo):,} TLE records.")

for k in range(len(satCatNo)):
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
