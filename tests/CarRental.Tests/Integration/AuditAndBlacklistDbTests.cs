using CarRental.Application.Common;
using CarRental.Application.Modules.Customers;
using CarRental.Domain.Common;
using CarRental.Domain.Modules.Audit;
using CarRental.Domain.Modules.Cars;
using CarRental.Domain.Modules.Customers;
using CarRental.Infrastructure.Persistence;
using CarRental.Infrastructure.Persistence.Repository;
using CarRental.Tests.Support;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace CarRental.Tests.Integration;

/// <summary>Interceptor audit và khớp blacklist trên LocalDB. Mỗi test dùng dữ liệu riêng (GUID) nên dùng chung 1 DB.</summary>
public sealed class AuditAndBlacklistDbTests : IClassFixture<TempDb>
{
    private readonly TempDb _db;
    public AuditAndBlacklistDbTests(TempDb db) => _db = db;

    private static string U() => Guid.NewGuid().ToString("N");

    private static Car NewCar() => new()
    {
        CarType = CarType.Sedan, Brand = "Toyota", Model = "Vios", LicensePlate = "51A-" + U()[..8],
        Seats = 5, CarAgeYears = 1, BasePricePerDay = 700_000
    };

    private static Customer NewCustomer(string? cccd = null, string? phone = null) => new()
    {
        FullName = "T", Email = U() + "@t.vn", PhoneNumber = phone ?? U()[..11], PasswordHash = "hash-goc", IdentityNumber = cccd
    };

    private async Task<List<AuditLog>> Logs(string entityType, string id)
    {
        await using var db = _db.NewContext();
        return await db.Set<AuditLog>().Where(a => a.EntityType == entityType && a.EntityId == id).OrderBy(a => a.Id).ToListAsync();
    }

    // ---------- Audit ----------

    [LocalDbFact]
    public async Task Audit_CarCreated_HasEntityIdAndActor()
    {
        var actor = new FakeActor { UserId = 5, Role = "Staff" };
        await using var db = _db.NewContext(actor);
        var car = NewCar();
        db.Cars.Add(car);
        await db.SaveChangesAsync();

        var logs = await Logs("Car", car.Id.ToString());
        var log = Assert.Single(logs, l => l.Action == "Car.Created");
        Assert.Equal(5, log.ActorId);
        Assert.Equal("Staff", log.ActorRole);
        Assert.Equal("127.0.0.1", log.IpAddress);
        Assert.Contains("Vios", log.Changes);
    }

    [LocalDbFact]
    public async Task Audit_CarStatusUpdate_ActionHasStatusSuffix_AndUpdatedAtIgnored()
    {
        var actor = new FakeActor();
        await using var db = _db.NewContext(actor);
        var car = NewCar();
        db.Cars.Add(car);
        await db.SaveChangesAsync();

        car.Status = CarStatus.BaoTri;
        car.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        var upd = Assert.Single(await Logs("Car", car.Id.ToString()), l => l.Action != "Car.Created");
        Assert.Equal("Car.Updated.Status", upd.Action);
        Assert.Contains("\"Status\"", upd.Changes);
        Assert.DoesNotContain("UpdatedAt", upd.Changes);
    }

    [LocalDbFact]
    public async Task Audit_OnlyUpdatedAtChanged_WritesNoLog()
    {
        await using var db = _db.NewContext(new FakeActor());
        var car = NewCar();
        db.Cars.Add(car);
        await db.SaveChangesAsync();

        car.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        Assert.Single(await Logs("Car", car.Id.ToString()));
    }

    [LocalDbFact]
    public async Task Audit_PasswordHash_IsMasked_OnCreateAndUpdate()
    {
        await using var db = _db.NewContext(new FakeActor());
        var c = NewCustomer();
        db.Customers.Add(c);
        await db.SaveChangesAsync();
        c.PasswordHash = "hash-moi-bi-mat";
        await db.SaveChangesAsync();

        var logs = await Logs("Customer", c.Id.ToString());
        Assert.Equal(2, logs.Count);
        foreach (var l in logs)
        {
            Assert.Contains("***", l.Changes);
            Assert.DoesNotContain("hash-goc", l.Changes);
            Assert.DoesNotContain("hash-moi-bi-mat", l.Changes);
        }
    }

    [LocalDbFact]
    public async Task Audit_IdentityAndDocumentValues_AreMasked()
    {
        await using var db = _db.NewContext(new FakeActor());
        var customer = NewCustomer(cccd: "123456789012");
        customer.Address = "private-home-address";
        db.Customers.Add(customer);
        await db.SaveChangesAsync();
        var doc = new CustomerDocument
        {
            CustomerId = customer.Id, Type = DocumentType.BangLai, Number = "987654321012",
            FrontKey = "private/license-front.webp", BackKey = "private/license-back.webp"
        };
        db.Add(doc);
        await db.SaveChangesAsync();
        customer.IdentityNumber = null;
        await db.SaveChangesAsync();

        var customerLogs = await Logs("Customer", customer.Id.ToString());
        Assert.Equal(2, customerLogs.Count);
        Assert.Contains("\"IdentityNumber\":[null,\"***\"]", customerLogs[0].Changes);
        Assert.Contains("\"IdentityNumber\":[\"***\",null]", customerLogs[1].Changes);
        foreach (var log in customerLogs)
        {
            Assert.Contains("\"IdentityNumber\"", log.Changes);
            Assert.DoesNotContain("123456789012", log.Changes);
            Assert.DoesNotContain("private-home-address", log.Changes);
        }
        var document = Assert.Single(await Logs("CustomerDocument", doc.Id.ToString()));
        Assert.Contains("\"Number\"", document.Changes);
        Assert.DoesNotContain("987654321012", document.Changes);
        Assert.DoesNotContain("private/license-", document.Changes);
    }

    [LocalDbFact]
    public async Task AdminChanges_ConcurrentRequests_CannotDeactivateBothAdmins()
    {
        await using var setup = _db.NewContext();
        var first = NewCustomer();
        var second = NewCustomer();
        first.Role = second.Role = UserRole.Admin;
        setup.AddRange(first, second);
        await setup.SaveChangesAsync();

        await using var db1 = _db.NewContext();
        await using var db2 = _db.NewContext();
        var hasher = Mock.Of<IPasswordHasher>();
        var service1 = new UserAdminService(new CustomerRepository(db1), hasher, db1, new FakeActor { UserId = first.Id });
        var service2 = new UserAdminService(new CustomerRepository(db2), hasher, db2, new FakeActor { UserId = second.Id });

        var outcomes = await Task.WhenAll(
            Record.ExceptionAsync(() => service1.LockAsync(second.Id, new LockUserRequest("test"))),
            Record.ExceptionAsync(() => service2.ChangeRoleAsync(first.Id, new ChangeRoleRequest(UserRole.Staff))));

        Assert.Single(outcomes, e => e is null);
        Assert.Equal("ADMIN_NOT_ACTIVE", Assert.IsType<ForbiddenException>(Assert.Single(outcomes, e => e is not null)).Code);
        Assert.Equal(1, await setup.Customers.CountAsync(c =>
            (c.Id == first.Id || c.Id == second.Id) && c.Role == UserRole.Admin && !c.IsLocked));
    }

    [LocalDbFact]
    public async Task Audit_NonWhitelistedEntity_NotLogged()
    {
        await using var db = _db.NewContext(new FakeActor());
        var car = NewCar();
        car.Images.Add(new CarImage { ImageUrl = "cars/a.webp", IsPrimary = true });
        db.Cars.Add(car);
        await db.SaveChangesAsync();

        Assert.False(await db.Set<AuditLog>().AnyAsync(a => a.EntityType == "CarImage"));
        Assert.False(await db.Set<AuditLog>().AnyAsync(a => a.EntityType == "AuditLog"));
    }

    [LocalDbFact]
    public async Task Audit_BlacklistEntryIsLogged()
    {
        await using var db = _db.NewContext(new FakeActor());
        var e = new BlacklistEntry { IdentityNumber = U()[..12], Level = BlacklistLevel.Chan, Reason = "r", CreatedById = 1 };
        db.Set<BlacklistEntry>().Add(e);
        await db.SaveChangesAsync();
        Assert.Single(await Logs("BlacklistEntry", e.Id.ToString()), l => l.Action == "BlacklistEntry.Created");
    }

    [LocalDbFact]
    public async Task Audit_ChangesJson_TruncatedAt8000()
    {
        await using var db = _db.NewContext(new FakeActor());
        var car = NewCar();
        car.Description = new string('x', 20_000);
        db.Cars.Add(car);
        await db.SaveChangesAsync();

        var log = Assert.Single(await Logs("Car", car.Id.ToString()));
        Assert.Equal(8000, log.Changes!.Length);
    }

    [LocalDbFact]
    public async Task Audit_NoInterceptor_NoLogs()
    {
        await using var db = _db.NewContext();
        var car = NewCar();
        db.Cars.Add(car);
        await db.SaveChangesAsync();
        Assert.Empty(await Logs("Car", car.Id.ToString()));
    }

    // ---------- Blacklist matching ----------

    private BlacklistService Svc(ApplicationDbContext db) =>
        new(new BlacklistRepository(db), new CustomerRepository(db), db, new FakeActor { UserId = 1 });

    private async Task<int> Block(string? cccd, string? phone, BlacklistLevel level, int? customerId = null)
    {
        await using var db = _db.NewContext();
        var dto = await Svc(db).CreateAsync(new CreateBlacklistRequest(customerId, cccd, phone, level, "lý do"));
        return dto.Id;
    }

    private async Task<int> Save(Customer c)
    {
        await using var db = _db.NewContext();
        db.Customers.Add(c);
        await db.SaveChangesAsync();
        return c.Id;
    }

    private async Task<ScreeningResult> Screen(int customerId)
    {
        await using var db = _db.NewContext();
        return await Svc(db).ScreenAsync(customerId);
    }

    [LocalDbFact]
    public async Task Match_ByCustomerId()
    {
        var id = await Save(NewCustomer());
        Assert.Null((await Screen(id)).Level);
        await Block(null, null, BlacklistLevel.CanhBao, customerId: id);
        Assert.Equal(BlacklistLevel.CanhBao, (await Screen(id)).Level);
    }

    [LocalDbFact]
    public async Task Match_ByIdentityNumber_OfAnotherAccount()
    {
        var cccd = U()[..12];
        await Block(cccd, null, BlacklistLevel.Chan);
        var newAccount = await Save(NewCustomer(cccd: cccd));
        Assert.Equal(BlacklistLevel.Chan, (await Screen(newAccount)).Level);
    }

    [LocalDbFact]
    public async Task Match_ByPhone_OfAnotherAccount()
    {
        var phone = U()[..11];
        await Block(null, phone, BlacklistLevel.Chan);
        var newAccount = await Save(NewCustomer(phone: phone));
        Assert.Equal(BlacklistLevel.Chan, (await Screen(newAccount)).Level);
    }

    [LocalDbFact]
    public async Task Match_HighestLevelWins_AcrossKeys()
    {
        var cccd = U()[..12];
        var id = await Save(NewCustomer(cccd: cccd));
        await Block(null, null, BlacklistLevel.CanhBao, customerId: id);
        await Block(cccd, null, BlacklistLevel.Chan);
        Assert.Equal(BlacklistLevel.Chan, (await Screen(id)).Level);
    }

    [LocalDbFact]
    public async Task Match_UnrelatedCustomer_NotMatched()
    {
        await Block(U()[..12], U()[..11], BlacklistLevel.Chan);
        var id = await Save(NewCustomer(cccd: U()[..12]));
        Assert.Null((await Screen(id)).Level);
    }

    [LocalDbFact]
    public async Task Remove_SetsRemovedAtOnly_RowKept_NoLongerMatches_SecondRemoveConflicts()
    {
        var cccd = U()[..12];
        var id = await Save(NewCustomer(cccd: cccd));
        var entryId = await Block(cccd, null, BlacklistLevel.Chan);

        await using (var db = _db.NewContext())
            await Svc(db).RemoveAsync(entryId, new RemoveBlacklistRequest("gỡ"));

        Assert.Null((await Screen(id)).Level);
        await using var check = _db.NewContext();
        var row = await check.Set<BlacklistEntry>().SingleAsync(e => e.Id == entryId);
        Assert.NotNull(row.RemovedAt);
        Assert.Equal("gỡ", row.RemoveReason);
        Assert.Equal(1, row.RemovedById);
        Assert.False(row.IsDeleted);
        Assert.Equal(BlacklistLevel.Chan, row.Level);

        var ex = await Assert.ThrowsAsync<CarRental.Application.Common.ConflictException>(() => Svc(check).RemoveAsync(entryId, new RemoveBlacklistRequest(null)));
        Assert.Equal("ALREADY_REMOVED", ex.Code);
    }

    [LocalDbFact]
    public async Task List_ActiveOnlyDefault_ExcludesRemoved()
    {
        var entryId = await Block(U()[..12], null, BlacklistLevel.CanhBao);
        await using (var db = _db.NewContext()) await Svc(db).RemoveAsync(entryId, new RemoveBlacklistRequest("test"));
        await using var q = _db.NewContext();
        var (active, _) = await Svc(q).ListAsync(new BlacklistFilterRequest(null, 1, 100));
        var (all, _) = await Svc(q).ListAsync(new BlacklistFilterRequest(false, 1, 100));
        Assert.DoesNotContain(active, e => e.Id == entryId);
        Assert.Contains(all, e => e.Id == entryId);
    }
}
