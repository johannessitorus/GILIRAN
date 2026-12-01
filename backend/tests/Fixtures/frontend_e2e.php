<?php

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (getenv('GILIRAN_E2E_FIXTURES') !== '1' || ! $app->environment('local')) {
    fwrite(STDERR, "Fixture ini hanya dapat dipakai pada API Docker pengujian lokal.\n");
    exit(1);
}

[$script, $supervisorEmail, $outgoingEmail, $recipientEmail] = $argv;

$fixture = DB::transaction(function () use ($supervisorEmail, $outgoingEmail, $recipientEmail) {
    $supervisor = DB::table('users')->where('role', 'SUPERVISOR')->where('email', $supervisorEmail)->sole();
    $department = $supervisor->department_id;
    $employees = DB::table('users')->where('role', 'EMPLOYEE')->where('department_id', $department)
        ->whereIn('email', [$outgoingEmail, $recipientEmail])->pluck('id', 'email');
    if ($employees->count() !== 2) {
        throw new RuntimeException('Fixture memerlukan dua karyawan di departemen Supervisor.');
    }

    $type = DB::table('shift_types')->insertGetId([
        'department_id' => $department, 'name' => 'Pagi',
        'start_local_time' => '08:00', 'end_local_time' => '16:00',
    ]);
    $day = CarbonImmutable::now('Asia/Jakarta')->subDays(2)->startOfDay();
    $shifts = [];
    foreach ([$outgoingEmail, $recipientEmail] as $index => $email) {
        $start = $day->addHours(8 + $index * 8);
        $shifts[] = DB::table('shift_assignments')->insertGetId([
            'department_id' => $department, 'shift_type_id' => $type,
            'employee_id' => $employees[$email], 'created_by' => $supervisor->id,
            'starts_at' => $start->utc()->toIso8601String(),
            'ends_at' => $start->addHours(8)->utc()->toIso8601String(), 'status' => 'COMPLETED',
        ]);
    }

    return [
        'day' => $day->toDateString(), 'type' => (string) $type,
        'outgoing' => (string) $shifts[0], 'recipient' => (string) $shifts[1],
        'employees' => $employees->map(fn ($id) => (string) $id),
    ];
});

echo json_encode($fixture, JSON_THROW_ON_ERROR);
