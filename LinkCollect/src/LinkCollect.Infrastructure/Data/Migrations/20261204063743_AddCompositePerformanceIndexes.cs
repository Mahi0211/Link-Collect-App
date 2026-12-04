using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LinkCollect.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCompositePerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Links_CollectionId_IsPublic_IsArchived",
                table: "Links",
                columns: new[] { "CollectionId", "IsPublic", "IsArchived" });

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_CollectionId_IsArchived",
                table: "Links",
                columns: new[] { "UserId", "CollectionId", "IsArchived" });

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_Domain",
                table: "Links",
                columns: new[] { "UserId", "Domain" });

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_IsArchived_CreatedAt",
                table: "Links",
                columns: new[] { "UserId", "IsArchived", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_Url",
                table: "Links",
                columns: new[] { "UserId", "Url" })
                .Annotation("MySql:IndexPrefixLength", new[] { 0, 255 });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Links_CollectionId_IsPublic_IsArchived",
                table: "Links");

            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_CollectionId_IsArchived",
                table: "Links");

            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_Domain",
                table: "Links");

            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_IsArchived_CreatedAt",
                table: "Links");

            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_Url",
                table: "Links");
        }
    }
}
