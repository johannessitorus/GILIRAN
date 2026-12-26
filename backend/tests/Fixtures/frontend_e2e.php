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

if (! str_starts_with(DB::connection()->getDatabaseName(), 'giliran_test')) {
    throw new RuntimeException('Gunakan database khusus pengujian dengan awalan giliran_test.');
}

if (($argv[1] ?? '') === 'expire-swap') {
    [, , $email, $id] = $argv;
    if (! str_ends_with($email, '@giliran.test')) {
        throw new RuntimeException('Gunakan akun uji.');
    }
    $actor = DB::table('users')->where('email', $email)->sole();
    $updated = DB::table('shift_swap_requests')->where('id', $id)->where('requester_id', $actor->id)
        ->where('status', 'PENDING_PEER')->update([
            'created_at' => now()->subHours(2), 'expires_at' => now()->subHour(),
        ]);
    if ($updated !== 1) {
        throw new RuntimeException('Permintaan uji tidak ditemukan.');
    }

    exit(0);
}

[$script, $supervisorEmail, $outgoingEmail, $recipientEmail, $replacementEmail] = $argv;

$fixture = DB::transaction(function () use ($supervisorEmail, $outgoingEmail, $recipientEmail, $replacementEmail) {
    $supervisor = DB::table('users')->where('role', 'SUPERVISOR')->where('email', $supervisorEmail)->sole();
    $department = $supervisor->department_id;
    $employees = DB::table('users')->where('role', 'EMPLOYEE')->where('department_id', $department)
        ->whereIn('email', [$outgoingEmail, $recipientEmail, $replacementEmail])->pluck('id', 'email');
    if ($employees->count() !== 3) {
        throw new RuntimeException('Fixture memerlukan tiga karyawan di departemen Supervisor.');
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
