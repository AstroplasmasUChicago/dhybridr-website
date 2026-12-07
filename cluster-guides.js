function clusterJob(machine, target, run) {
  const gpu = target === 'gpu';
  let environment;
  if (machine === 'midway2') {
    environment = ['module load hdf5/1.10.7+intelmpi-2018.2.199+intel-18.0'];
  } else if (machine === 'midway3' && !gpu) {
    environment = ['module load oneapi/2025.3 hdf5/2.1.1+oneapi-2025.3'];
  } else if (machine === 'aurora') {
    environment = ['module restore', 'module load hdf5'];
  } else {
    environment = ['DH_MODE=' + target + ' source ../machines/' + machine + '/' + machine + '.sh'];
  }
  if (gpu) environment.push('export OMP_TARGET_OFFLOAD=MANDATORY');

  if (machine === 'aurora' || machine === 'polaris') {
    const polaris = machine === 'polaris';
    const filename = machine + '-' + target + '-first-run.pbs';
    let launcher = 'mpiexec -n 1';
    if (gpu) {
      environment.push('export OMP_NUM_THREADS=1  # Use one CPU thread for this GPU run.');
      launcher += polaris
        ? ' --depth=1 --cpu-bind depth ../machines/polaris/polaris-gpu-bind.sh'
        : ' ../machines/aurora/gpu_tile_compact.sh';
    }
    return {
      filename, launch: 'qsub -A YOUR_PROJECT ' + filename, queue: 'qstat -u "$USER"',
      script: [
        '#!/bin/bash -l',
        '#PBS -N dhr-first',
        '#PBS -q debug',
        polaris ? '#PBS -l select=1:system=polaris' : '#PBS -l select=1',
        '#PBS -l walltime=00:20:00',
        polaris ? '#PBS -l filesystems=home:eagle' : '#PBS -l filesystems=home:flare',
        '#PBS -j oe',
        '',
        'set -e  # Stop if a setup command fails.',
        'cd "$PBS_O_WORKDIR"  # Return to the directory where you ran qsub.',
        ...environment,
        launcher + ' ' + run
      ].join('\n')
    };
  }

  const filename = machine + '-' + target + '-first-run.sbatch';
  let partition = machine === 'midway2' ? 'broadwl' : 'caslake';
  let launcher = 'mpirun -np 1';
  let resources = ['#SBATCH --mem=4G'];
  if (machine === 'frontier') {
    partition = 'batch';
    resources = [];
    launcher = gpu ? 'srun -n 1 --gpus-per-task=1 --gpu-bind=closest' : 'srun -n 1';
    environment.push('export HDF5_USE_FILE_LOCKING=FALSE');
  } else if (gpu) {
    partition = 'gpu';
    resources = [
      '#SBATCH --qos=gpu', '#SBATCH --gres=gpu:1', '#SBATCH --constraint=v100',
      '#SBATCH --cpus-per-task=4', '#SBATCH --mem=8G'
    ];
    environment.push('export PATH="${DH_MPI_FC%/*}:$PATH"', 'export LD_LIBRARY_PATH="$HDF5_ROOT/lib:${LD_LIBRARY_PATH:-}"');
  }
  return {
    filename, launch: 'sbatch --account=YOUR_ACCOUNT --partition=' + partition + ' ' + filename,
    queue: machine === 'midway3' ? 'squeue --me' : 'squeue -u "$USER"',
    script: [
      '#!/bin/bash -l',
      '#SBATCH --job-name=dhr-first',
      '#SBATCH --nodes=1',
      '#SBATCH --ntasks=1',
      ...resources,
      '#SBATCH --time=00:20:00',
      '',
      'set -e  # Stop if a setup command fails.',
      ...environment,
      launcher + ' ' + run
    ].join('\n')
  };
}
